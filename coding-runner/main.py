"""Dedicated Docker execution worker. Never mount its Docker socket in the platform API."""
import asyncio
import base64
import os
import secrets
import uuid
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="AspirePath isolated runner", docs_url=None, redoc_url=None, openapi_url=None)
LANGUAGES = {
    "python": ("python:3.12-slim", "main.py", "", "python -I main.py"),
    "javascript": ("node:24-bookworm-slim", "main.js", "", "node main.js"),
    "java": ("eclipse-temurin:21-jdk", "Main.java", "javac -J-Xmx128m Main.java", "java -Xmx128m Main"),
    "c": ("gcc:14-bookworm", "main.c", "gcc -O0 main.c -o main", "./main"),
    "cpp": ("gcc:14-bookworm", "main.cpp", "g++ -O0 main.cpp -o main", "./main"),
}
MAX_OUTPUT = 16384
MAX_TIME = 12
slots = asyncio.Semaphore(2)


class Case(BaseModel):
    stdin: str = Field(max_length=4096)
    expected: str = Field(max_length=4096)


class RunRequest(BaseModel):
    language: Literal["python", "javascript", "java", "c", "cpp"]
    code: str = Field(min_length=1, max_length=12000)
    cases: list[Case] = Field(min_length=1, max_length=4)


def authorize(value: str | None):
    token = os.environ.get("ASPIRE_RUNNER_TOKEN", "")
    if not token or not secrets.compare_digest(value or "", f"Bearer {token}"):
        raise HTTPException(401, "Runner authentication required.")


async def cleanup(name, process):
    try:
        removal = await asyncio.create_subprocess_exec("docker", "rm", "-f", name,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
        await asyncio.wait_for(removal.wait(), timeout=5)
    except (OSError, asyncio.TimeoutError):
        pass
    if process.returncode is None:
        process.kill()
        await process.wait()


async def execute(language, code, stdin):
    image, filename, compile_command, run_command = LANGUAGES[language]
    name = f"aspire-code-{uuid.uuid4().hex}"
    # The command contains only allow-listed language constants. Source and input are data sent over stdin.
    script = (
        f'cd /work; umask 077; ulimit -f 128; '
        f'IFS= read -r source; IFS= read -r input; '
        f'printf "%s" "$source" | base64 -d > {filename}; '
        'printf "%s" "$input" | base64 -d > input.txt; '
        + (f'{compile_command} > compile.txt 2>&1 || exit 41; ' if compile_command else '')
        + f'{run_command} < input.txt > output.txt 2> error.txt; status=$?; '
        'test "$status" -eq 0 || exit 42; head -c 8193 output.txt'
    )
    command = [
        "docker", "run", "--rm", "--name", name, "--pull", "never", "-i",
        "--network", "none", "--read-only", "--user", "65532:65532",
        "--cap-drop", "ALL", "--security-opt", "no-new-privileges=true",
        "--memory", "512m", "--memory-swap", "512m", "--cpus", "1",
        "--pids-limit", "64", "--ulimit", "nofile=128:128", "--log-driver", "none",
        "--tmpfs", "/work:rw,exec,nosuid,nodev,size=64m,mode=1777",
        "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777",
        "--workdir", "/work", "--entrypoint", "/bin/sh", image, "-c", script,
    ]
    try:
        process = await asyncio.create_subprocess_exec(*command, stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    except OSError:
        return "unavailable", ""
    payload = base64.b64encode(code.encode()) + b"\n" + base64.b64encode(stdin.encode()) + b"\n"

    async def read():
        process.stdin.write(payload)
        await process.stdin.drain()
        process.stdin.close()
        output = bytearray()
        while True:
            chunk = await process.stdout.read(4096)
            if not chunk:
                break
            output.extend(chunk)
            if len(output) > MAX_OUTPUT:
                return "output_limit", ""
        status = await process.wait()
        if status == 0:
            return ("completed", output.decode("utf-8", errors="replace")) if len(output) <= 8192 else ("output_limit", "")
        return {41: ("compile_error", ""), 42: ("runtime_error", ""), 125: ("unavailable", "")}.get(status, ("runtime_error", ""))

    try:
        return await asyncio.wait_for(read(), timeout=MAX_TIME)
    except asyncio.TimeoutError:
        return "timeout", ""
    except (BrokenPipeError, ConnectionResetError):
        return "unavailable", ""
    finally:
        await cleanup(name, process)


@app.get("/health")
async def health(authorization: str | None = Header(None)):
    authorize(authorization)
    return {"ready": True}


@app.post("/execute")
async def run(body: RunRequest, authorization: str | None = Header(None)):
    authorize(authorization)
    # Fail fast instead of creating an unbounded queue of student programs.
    if slots.locked():
        raise HTTPException(429, "Runner is busy; try again later.")
    async with slots:
        results = []
        for case in body.cases:
            status, output = await execute(body.language, body.code, case.stdin)
            results.append({"status": status, "passed": status == "completed" and output.strip() == case.expected.strip()})
            if status == "unavailable":
                raise HTTPException(503, "Execution service is unavailable.")
        return {"cases": results}
