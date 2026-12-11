"""Resilient Gemini client shared by every AI feature.

One call goes through, in order:
  cache -> single-flight (identical in-flight calls share one request) -> bounded
  queue (semaphore) -> models in priority order -> keys in least-recently-used order.

Failures are handled per cause:
  429 quota          -> that key cools down (server retry hint, else exponential), next key
  401/403, bad key   -> that key is benched for an hour, next key
  404 model          -> that model is skipped for an hour, next model
  5xx, timeout       -> next model; a model that keeps failing trips its breaker for a while
  bad JSON, blocked  -> next model
Everything runs inside one time budget. When nothing works the caller gets
GeminiUnavailable and uses its rule-based fallback, so the feature never goes down.

State is in memory, which is correct while the API runs one process (WEB_CONCURRENCY=1).
Keys are never logged; logs name a key by its position only.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import random
import re
import time
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

KEY_INVALID_COOLDOWN = 3600.0
MODEL_MISSING_COOLDOWN = 3600.0
RATE_LIMIT_BASE_COOLDOWN = 30.0
RATE_LIMIT_MAX_COOLDOWN = 900.0
BREAKER_THRESHOLD = 3
BREAKER_COOLDOWN = 60.0
MIN_ATTEMPT_SECONDS = 1.0
BLOCKED_FINISH_REASONS = {"SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"}


_SYSTEM_KEY = "_system_instruction"


class GeminiUnavailable(Exception):
    """No model or key could produce a usable answer within the budget."""


@dataclass
class GeminiResult:
    text: str
    model: str
    data: Any = None
    cached: bool = False
    attempts: int = 1


@dataclass
class _KeyState:
    index: int
    key: str
    cooldown_until: float = 0.0
    rate_limit_strikes: int = 0
    last_used: float = 0.0
    successes: int = 0
    failures: int = 0


@dataclass
class _ModelState:
    name: str
    open_until: float = 0.0
    consecutive_failures: int = 0
    successes: int = 0
    failures: int = 0


@dataclass
class _Outcome:
    """What one HTTP attempt means for the retry loop."""
    kind: str  # ok | key_cooldown | key_invalid | model_missing | model_error | content | fatal
    detail: str = ""
    cooldown: float = 0.0
    result: Optional[GeminiResult] = None


def split_keys(*raw_values: str) -> List[str]:
    keys: List[str] = []
    for raw in raw_values:
        for part in re.split(r"[\s,;]+", raw or ""):
            part = part.strip().strip('"').strip("'")
            if part and part not in keys:
                keys.append(part)
    return keys


def split_models(primary: str, fallbacks: str) -> List[str]:
    models: List[str] = []
    for name in [primary or "", *(fallbacks or "").split(",")]:
        name = name.strip()
        if name and name not in models:
            models.append(name)
    return models


def _parse_retry_delay(resp: httpx.Response) -> Optional[float]:
    header = resp.headers.get("retry-after")
    if header:
        try:
            return float(header)
        except ValueError:
            pass
    try:
        for detail in resp.json().get("error", {}).get("details", []) or []:
            delay = detail.get("retryDelay")
            if isinstance(delay, str) and delay.endswith("s"):
                return float(delay[:-1])
    except Exception:
        pass
    return None


def _error_status(resp: httpx.Response) -> str:
    try:
        err = resp.json().get("error", {})
        reasons = " ".join(str(d.get("reason", "")) for d in err.get("details", []) or [])
        return f"{err.get('status', '')} {reasons}".strip()
    except Exception:
        return ""


def _strip_fences(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    return text


def _extract_text(data: Dict[str, Any]) -> tuple[str, str]:
    candidates = data.get("candidates") or []
    if not candidates:
        block = (data.get("promptFeedback") or {}).get("blockReason")
        return "", block or "EMPTY"
    first = candidates[0]
    parts = (first.get("content") or {}).get("parts") or []
    # Thinking models may return their reasoning as parts flagged "thought"; skip those.
    text = "".join(p.get("text", "") for p in parts if not p.get("thought"))
    return text.strip(), first.get("finishReason") or ""


class GeminiClient:
    def __init__(
        self,
        keys: List[str],
        models: List[str],
        *,
        max_concurrency: int = 4,
        queue_timeout: float = 8.0,
        cache_ttl: float = 3600.0,
        cache_size: int = 256,
        transport: Optional[httpx.AsyncBaseTransport] = None,
        clock: Callable[[], float] = time.monotonic,
    ):
        self._keys = [_KeyState(i + 1, k) for i, k in enumerate(keys)]
        self._models = {m: _ModelState(m) for m in models}
        self._model_order = list(models)
        self._max_concurrency = max(1, max_concurrency)
        self._queue_timeout = queue_timeout
        self._cache_ttl = cache_ttl
        self._cache_size = cache_size
        self._cache: "OrderedDict[str, tuple[float, GeminiResult]]" = OrderedDict()
        self._inflight: Dict[str, asyncio.Future] = {}
        self._transport = transport
        self._clock = clock
        self._semaphore: Optional[asyncio.Semaphore] = None
        self._semaphore_loop: Optional[asyncio.AbstractEventLoop] = None
        self._waiting = 0
        self.stats = {"requests": 0, "cache_hits": 0, "shared_inflight": 0, "fallbacks": 0, "queue_rejections": 0}

    @property
    def configured(self) -> bool:
        return bool(self._keys and self._models)

    # ---- public -------------------------------------------------------------

    async def generate(
        self,
        *,
        contents: List[Dict[str, Any]],
        generation_config: Optional[Dict[str, Any]] = None,
        json_mode: bool = False,
        cache: bool = True,
        budget: float = 25.0,
        system_instruction: Optional[str] = None,
    ) -> GeminiResult:
        if not self.configured:
            raise GeminiUnavailable("Gemini is not configured")
        self.stats["requests"] += 1
        config = dict(generation_config or {})
        if system_instruction:
            # Sent as the request's systemInstruction field, not as generation config (see _attempt).
            config[_SYSTEM_KEY] = system_instruction
        if json_mode:
            config.setdefault("responseMimeType", "application/json")
        cache_key = self._cache_key(contents, config, json_mode)

        if cache:
            hit = self._cache_get(cache_key)
            if hit:
                self.stats["cache_hits"] += 1
                return hit

        existing = self._inflight.get(cache_key)
        if existing is not None and existing.get_loop() is asyncio.get_running_loop():
            self.stats["shared_inflight"] += 1
            return await asyncio.shield(existing)

        future: asyncio.Future = asyncio.get_running_loop().create_future()
        self._inflight[cache_key] = future
        try:
            result = await self._run(contents, config, json_mode, budget)
            if cache:
                self._cache_put(cache_key, result)
            future.set_result(result)
            return result
        except BaseException as exc:
            if not future.done():
                future.set_exception(exc if isinstance(exc, Exception) else GeminiUnavailable("cancelled"))
                future.exception()  # mark retrieved so asyncio does not warn
            self.stats["fallbacks"] += 1
            raise
        finally:
            self._inflight.pop(cache_key, None)

    def status(self) -> Dict[str, Any]:
        now = self._clock()
        return {
            "configured": self.configured,
            "keys_total": len(self._keys),
            "keys_ready": sum(1 for k in self._keys if k.cooldown_until <= now),
            "keys": [
                {
                    "key": f"#{k.index}",
                    "ready": k.cooldown_until <= now,
                    "cooldown_seconds": max(0, round(k.cooldown_until - now)),
                    "successes": k.successes,
                    "failures": k.failures,
                }
                for k in self._keys
            ],
            "models": [
                {
                    "model": m.name,
                    "ready": m.open_until <= now,
                    "cooldown_seconds": max(0, round(m.open_until - now)),
                    "successes": m.successes,
                    "failures": m.failures,
                }
                for m in (self._models[n] for n in self._model_order)
            ],
            "queue": {"max_concurrency": self._max_concurrency, "waiting": self._waiting},
            "cache_entries": len(self._cache),
            **self.stats,
        }

    # ---- internals ----------------------------------------------------------

    def _cache_key(self, contents, config, json_mode) -> str:
        blob = json.dumps({"c": contents, "g": config, "j": json_mode}, sort_keys=True, ensure_ascii=False)
        return hashlib.sha256(blob.encode("utf-8")).hexdigest()

    def _cache_get(self, key: str) -> Optional[GeminiResult]:
        entry = self._cache.get(key)
        if not entry:
            return None
        expires, result = entry
        if expires < self._clock():
            self._cache.pop(key, None)
            return None
        self._cache.move_to_end(key)
        return GeminiResult(result.text, result.model, result.data, cached=True, attempts=0)

    def _cache_put(self, key: str, result: GeminiResult) -> None:
        if self._cache_ttl <= 0:
            return
        self._cache[key] = (self._clock() + self._cache_ttl, result)
        self._cache.move_to_end(key)
        while len(self._cache) > self._cache_size:
            self._cache.popitem(last=False)

    def _get_semaphore(self) -> asyncio.Semaphore:
        loop = asyncio.get_running_loop()
        if self._semaphore is None or self._semaphore_loop is not loop:
            self._semaphore = asyncio.Semaphore(self._max_concurrency)
            self._semaphore_loop = loop
        return self._semaphore

    def _ready_keys(self, exclude: set) -> List[_KeyState]:
        now = self._clock()
        ready = [k for k in self._keys if k.cooldown_until <= now and k.index not in exclude]
        return sorted(ready, key=lambda k: k.last_used)

    async def _run(self, contents, config, json_mode, budget) -> GeminiResult:
        deadline = self._clock() + budget
        semaphore = self._get_semaphore()
        self._waiting += 1
        try:
            wait = max(0.1, min(self._queue_timeout, deadline - self._clock()))
            await asyncio.wait_for(semaphore.acquire(), timeout=wait)
        except asyncio.TimeoutError:
            self.stats["queue_rejections"] += 1
            raise GeminiUnavailable("AI queue is full; try again shortly")
        finally:
            self._waiting -= 1
        try:
            return await self._attempt_all(contents, config, json_mode, deadline)
        finally:
            semaphore.release()

    async def _attempt_all(self, contents, config, json_mode, deadline) -> GeminiResult:
        reasons: List[str] = []
        attempts = 0
        async with httpx.AsyncClient(transport=self._transport) as http:
            for model_name in self._model_order:
                model = self._models[model_name]
                if model.open_until > self._clock():
                    reasons.append(f"{model_name}: breaker open")
                    continue
                tried: set = set()
                while True:
                    remaining = deadline - self._clock()
                    if remaining < MIN_ATTEMPT_SECONDS:
                        reasons.append("time budget spent")
                        raise GeminiUnavailable("; ".join(reasons))
                    keys = self._ready_keys(tried)
                    if not keys:
                        reasons.append(f"{model_name}: no ready keys")
                        break
                    key = keys[0]
                    tried.add(key.index)
                    key.last_used = self._clock()
                    attempts += 1
                    outcome = await self._attempt(http, model_name, key, contents, config, json_mode, remaining)

                    if outcome.kind == "ok":
                        key.successes += 1
                        key.rate_limit_strikes = 0
                        model.successes += 1
                        model.consecutive_failures = 0
                        outcome.result.attempts = attempts
                        if attempts > 1:
                            logger.info("Gemini answered on attempt %d (model %s, key #%d)", attempts, model_name, key.index)
                        return outcome.result

                    reasons.append(f"{model_name} key#{key.index}: {outcome.kind} {outcome.detail}".strip())
                    logger.warning("Gemini %s key#%d %s %s", model_name, key.index, outcome.kind, outcome.detail)

                    if outcome.kind == "key_cooldown":
                        key.failures += 1
                        key.rate_limit_strikes += 1
                        backoff = min(RATE_LIMIT_MAX_COOLDOWN, RATE_LIMIT_BASE_COOLDOWN * 2 ** (key.rate_limit_strikes - 1))
                        key.cooldown_until = self._clock() + max(outcome.cooldown or 0, backoff)
                        continue
                    if outcome.kind == "key_invalid":
                        key.failures += 1
                        key.cooldown_until = self._clock() + KEY_INVALID_COOLDOWN
                        continue
                    if outcome.kind == "model_missing":
                        model.failures += 1
                        model.open_until = self._clock() + MODEL_MISSING_COOLDOWN
                        break
                    if outcome.kind in ("model_error", "content"):
                        model.failures += 1
                        model.consecutive_failures += 1
                        if model.consecutive_failures >= BREAKER_THRESHOLD:
                            model.open_until = self._clock() + BREAKER_COOLDOWN
                            model.consecutive_failures = 0
                        await asyncio.sleep(random.uniform(0.05, 0.25))
                        break
                    raise GeminiUnavailable("; ".join(reasons))
        raise GeminiUnavailable("; ".join(reasons) or "no models configured")

    async def _attempt(self, http, model_name, key, contents, config, json_mode, remaining) -> _Outcome:
        url = f"{API_BASE}/{model_name}:generateContent"
        config = dict(config)
        system = config.pop(_SYSTEM_KEY, None)
        payload = {"contents": contents, "generationConfig": config}
        if system:
            payload["systemInstruction"] = {"parts": [{"text": system}]}
        try:
            resp = await http.post(
                url,
                json=payload,
                headers={"x-goog-api-key": key.key},
                timeout=httpx.Timeout(remaining, connect=min(5.0, remaining)),
            )
        except httpx.TimeoutException:
            return _Outcome("model_error", "timeout")
        except httpx.HTTPError as exc:
            return _Outcome("model_error", type(exc).__name__)

        code = resp.status_code
        if code == 200:
            try:
                data = resp.json()
            except ValueError:
                return _Outcome("model_error", "non-JSON body")
            text, finish = _extract_text(data)
            if finish in BLOCKED_FINISH_REASONS:
                return _Outcome("content", f"blocked ({finish})")
            if not text:
                return _Outcome("content", f"empty ({finish or 'no text'})")
            parsed = None
            if json_mode:
                try:
                    parsed = json.loads(_strip_fences(text))
                except ValueError:
                    return _Outcome("content", f"invalid JSON ({finish})")
            version = data.get("modelVersion") or model_name
            return _Outcome("ok", result=GeminiResult(text=text, model=version, data=parsed))

        status = _error_status(resp)
        if code == 429:
            return _Outcome("key_cooldown", status, cooldown=_parse_retry_delay(resp) or 0.0)
        if code in (401, 403) or "API_KEY_INVALID" in status or "API_KEY" in status:
            return _Outcome("key_invalid", f"HTTP {code} {status}")
        if code == 404:
            return _Outcome("model_missing", status)
        if code >= 500 or code == 408:
            return _Outcome("model_error", f"HTTP {code} {status}")
        return _Outcome("fatal", f"HTTP {code} {status}")


_client: Optional[GeminiClient] = None


def get_gemini_client() -> GeminiClient:
    """Process-wide client built from settings on first use."""
    global _client
    if _client is None:
        from app.core.config import settings

        _client = GeminiClient(
            split_keys(settings.GEMINI_API_KEY, settings.GEMINI_API_KEYS),
            split_models(settings.GEMINI_MODEL, settings.GEMINI_FALLBACK_MODELS),
            max_concurrency=settings.GEMINI_MAX_CONCURRENCY,
            queue_timeout=settings.GEMINI_QUEUE_TIMEOUT_SECONDS,
            cache_ttl=settings.GEMINI_CACHE_TTL_SECONDS,
        )
    return _client


def reset_gemini_client(client: Optional[GeminiClient] = None) -> None:
    """Tests and settings reloads swap the process-wide client."""
    global _client
    _client = client


def text_contents(prompt: str) -> List[Dict[str, Any]]:
    return [{"role": "user", "parts": [{"text": prompt}]}]
