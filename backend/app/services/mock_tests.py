"""Drive-linked and standalone mock tests, participation, reviews, and publishing (CR-06)."""
import csv
import hashlib
import io
import json
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campus_drive import CampusDrive, EligibilityResult, PlacementApplication
from app.models.institution import Institution, StudentMembership, StudentRoster
from app.models.mock_test import MockTest, MockTestAudit, MockTestParticipant
from app.models.placement_profile import PlacementProfile
from app.models.user import User, UserRole
from app.services.campus_drives import export_cell, notify_once
from app.services.placement_profile import essential_progress, is_essential_complete, reviewer_scope
from app.services.spreadsheet_import import spreadsheet_csv


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: Optional[datetime]) -> Optional[datetime]:
    return value.replace(tzinfo=timezone.utc) if value and value.tzinfo is None else value


def _dt(value, label: str) -> Optional[datetime]:
    if not value:
        return None
    try:
        return _aware(datetime.fromisoformat(str(value).replace("Z", "+00:00")))
    except ValueError:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"{label} is not a valid date.")


async def _pick_institution(db: AsyncSession, user: User, institution_id: Optional[UUID]) -> UUID:
    scope = await reviewer_scope(db, user)
    if scope is None:
        if not institution_id:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Choose a college.")
        inst = await db.get(Institution, institution_id)
        if not inst or inst.status != "approved":
            raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
        return inst.id
    if institution_id is not None:
        if institution_id not in scope:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "College not found.")
        return institution_id
    return scope[0]


async def _test_in_scope(db: AsyncSession, user: User, test_id: UUID) -> MockTest:
    scope = await reviewer_scope(db, user)
    row = await db.get(MockTest, test_id)
    if not row or (scope is not None and row.institution_id not in scope):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mock test not found.")
    return row


async def _counts(db: AsyncSession, test_row: MockTest) -> dict:
    rows = (
        await db.execute(select(MockTestParticipant).where(MockTestParticipant.test_id == test_row.id))
    ).scalars().all()
    accepted = sum(1 for r in rows if r.status != "withdrawn")
    attended = sum(1 for r in rows if r.status == "attended")
    absent = sum(1 for r in rows if r.status == "absent")
    reviewed = sum(1 for r in rows if r.score is not None or bool((r.review or "").strip()))
    published = sum(1 for r in rows if r.result_state == "published")
    return {
        "accepted": accepted,
        "attended": attended,
        "absent": absent,
        "reviewed": reviewed,
        "published": published,
    }


async def test_read(db: AsyncSession, test_row: MockTest) -> dict:
    return {
        "id": test_row.id,
        "institution_id": test_row.institution_id,
        "drive_id": test_row.drive_id,
        "title": test_row.title,
        "description": test_row.description,
        "instructions": test_row.instructions,
        "attachment_url": test_row.attachment_url,
        "mode": test_row.mode,
        "start_at": _aware(test_row.start_at),
        "end_at": _aware(test_row.end_at),
        "duration_minutes": test_row.duration_minutes,
        "venue_or_link": test_row.venue_or_link,
        "max_score": test_row.max_score,
        "pass_score": test_row.pass_score,
        "accept_deadline": _aware(test_row.accept_deadline),
        "withdraw_deadline": _aware(test_row.withdraw_deadline),
        "audience": test_row.audience or {},
        "status": test_row.status,
        "published_at": _aware(test_row.published_at),
        "created_at": test_row.created_at,
        "counts": await _counts(db, test_row),
    }


async def create_test(db: AsyncSession, user: User, data: dict) -> MockTest:
    drive_id = data.get("drive_id")
    if drive_id is not None:
        scope = await reviewer_scope(db, user)
        drive = await db.get(CampusDrive, drive_id)
        if not drive or (scope is not None and drive.institution_id not in scope):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Drive not found.")
        institution_id = drive.institution_id
    else:
        institution_id = await _pick_institution(db, user, data.get("institution_id"))

    title = (data.get("title") or "").strip()
    if not title:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Title is required.")
    max_score = float(data.get("max_score") or 100)
    if max_score <= 0 or max_score > 10000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Maximum score must be positive.")
    pass_score = data.get("pass_score")
    if pass_score is not None and (float(pass_score) < 0 or float(pass_score) > max_score):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Pass score must be between 0 and maximum score.")

    row = MockTest(
        institution_id=institution_id,
        drive_id=drive_id,
        created_by=user.id,
        title=title[:200],
        description=(data.get("description") or "").strip(),
        instructions=(data.get("instructions") or "").strip(),
        attachment_url=(data.get("attachment_url") or "").strip() or None,
        mode=data.get("mode") or "offline",
        start_at=_dt(data.get("start_at"), "Start time"),
        end_at=_dt(data.get("end_at"), "End time"),
        duration_minutes=int(data.get("duration_minutes") or 60),
        venue_or_link=(data.get("venue_or_link") or "").strip() or None,
        max_score=max_score,
        pass_score=float(pass_score) if pass_score is not None else None,
        accept_deadline=_dt(data.get("accept_deadline"), "Accept deadline"),
        withdraw_deadline=_dt(data.get("withdraw_deadline"), "Withdraw deadline"),
        audience=data.get("audience") or {"kind": "eligible" if drive_id else "all"},
        status="draft",
    )
    db.add(row)
    await db.commit()
    return row


async def list_tests(db: AsyncSession, user: User, drive_id: Optional[UUID] = None, standalone: bool = False) -> list[dict]:
    scope = await reviewer_scope(db, user)
    stmt = select(MockTest).order_by(desc(MockTest.created_at)).limit(200)
    if scope is not None:
        stmt = stmt.where(MockTest.institution_id.in_(scope))
    if drive_id is not None:
        stmt = stmt.where(MockTest.drive_id == drive_id)
    elif standalone:
        stmt = stmt.where(MockTest.drive_id.is_(None))
    rows = (await db.execute(stmt)).scalars().all()
    return [await test_read(db, r) for r in rows]


async def publish_test(db: AsyncSession, user: User, test_id: UUID) -> MockTest:
    row = await _test_in_scope(db, user, test_id)
    if row.status == "published":
        return row
    row.status = "published"
    row.published_at = utcnow()
    await db.commit()
    return row


async def list_participants(
    db: AsyncSession,
    user: User,
    test_id: UUID,
    roll: str = "",
    branch: str = "",
    batch: Optional[int] = None,
    status_filter: str = "",
) -> list[dict]:
    row = await _test_in_scope(db, user, test_id)
    stmt = (
        select(MockTestParticipant, User.full_name, User.email, StudentMembership.roll_number, PlacementProfile)
        .join(User, User.id == MockTestParticipant.user_id)
        .outerjoin(
            StudentMembership,
            (StudentMembership.user_id == MockTestParticipant.user_id)
            & (StudentMembership.institution_id == row.institution_id),
        )
        .outerjoin(PlacementProfile, PlacementProfile.user_id == MockTestParticipant.user_id)
        .where(MockTestParticipant.test_id == row.id)
        .order_by(StudentMembership.roll_number, User.full_name)
    )
    rows = (await db.execute(stmt)).all()
    out = []
    roll_q = (roll or "").strip().upper()
    branch_q = (branch or "").strip().lower()
    for p, full_name, email, roll_number, profile in rows:
        if roll_q and roll_q not in (roll_number or "").upper():
            continue
        if branch_q and (not profile or (profile.branch or "").lower() != branch_q):
            continue
        if batch is not None and (not profile or profile.graduation_year != batch):
            continue
        if status_filter and p.status != status_filter:
            continue
        pct = round((p.score / row.max_score) * 100, 1) if p.score is not None and row.max_score else None
        out.append({
            "id": p.id,
            "test_id": p.test_id,
            "user_id": p.user_id,
            "name": full_name,
            "email": email,
            "roll_number": roll_number or "",
            "branch": profile.branch if profile else None,
            "batch": profile.graduation_year if profile else None,
            "status": p.status,
            "score": p.score,
            "max_score": row.max_score,
            "percentage": pct,
            "review": p.review,
            "feedback": p.feedback,
            "weak_areas": p.weak_areas,
            "improvements": p.improvements,
            "result_state": p.result_state,
            "published_at": _aware(p.published_at),
            "accepted_at": _aware(p.accepted_at),
        })
    return out


async def review_participant(db: AsyncSession, user: User, test_id: UUID, student_id: UUID, data: dict) -> MockTestParticipant:
    row = await _test_in_scope(db, user, test_id)
    p = (
        await db.execute(
            select(MockTestParticipant).where(
                MockTestParticipant.test_id == row.id, MockTestParticipant.user_id == student_id
            )
        )
    ).scalar_one_or_none()
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Participant not found.")
    was_published = p.result_state == "published"
    correction_reason = (data.get("correction_reason") or "").strip() or None
    if was_published and not correction_reason:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Correction reason is required to edit a published result.")

    attendance = data.get("attendance") or p.status
    if attendance not in ("accepted", "attended", "absent"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Invalid attendance status.")
    score = data.get("score")
    if attendance == "absent":
        if score is not None:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Absent students cannot have a score.")
    elif score is not None:
        score = float(score)
        if score < 0 or score > row.max_score:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, f"Score must be between 0 and {row.max_score:g}.")

    old_vals = {"status": p.status, "score": p.score, "review": p.review, "result_state": p.result_state}
    p.status = attendance
    p.score = score
    if "review" in data:
        p.review = (data["review"] or "").strip() or None
    if "feedback" in data:
        p.feedback = (data["feedback"] or "").strip() or None
    if "weak_areas" in data:
        p.weak_areas = (data["weak_areas"] or "").strip() or None
    if "improvements" in data:
        p.improvements = (data["improvements"] or "").strip() or None
    if data.get("publish"):
        p.result_state = "published"
        p.published_by = user.id
        p.published_at = utcnow()
        await notify_once(
            db,
            p.user_id,
            f"mock_result:{row.id}:{p.user_id}:{p.published_at.date().isoformat()}",
            f"Mock test result published: {row.title}",
            "Your score and faculty review are now available.",
            "SUCCESS",
            "/campus-placements",
        )
    new_vals = {"status": p.status, "score": p.score, "review": p.review, "result_state": p.result_state}
    db.add(
        MockTestAudit(
            test_id=row.id,
            participant_id=p.id,
            actor_id=user.id,
            action="edit_published" if was_published else ("publish" if data.get("publish") else "save_draft"),
            old_values=old_vals,
            new_values=new_vals,
            correction_reason=correction_reason,
        )
    )
    await db.commit()
    return p


async def publish_all_reviewed(db: AsyncSession, user: User, test_id: UUID) -> dict:
    row = await _test_in_scope(db, user, test_id)
    rows = (
        await db.execute(
            select(MockTestParticipant).where(
                MockTestParticipant.test_id == row.id,
                MockTestParticipant.result_state == "draft",
            )
        )
    ).scalars().all()
    now = utcnow()
    count = 0
    for p in rows:
        if p.score is None and not (p.review or "").strip() and p.status != "absent":
            continue
        p.result_state = "published"
        p.published_by = user.id
        p.published_at = now
        db.add(
            MockTestAudit(
                test_id=row.id, participant_id=p.id, actor_id=user.id,
                action="publish_all", old_values={"result_state": "draft"}, new_values={"result_state": "published"},
            )
        )
        await notify_once(
            db, p.user_id, f"mock_result:{row.id}:{p.user_id}:{now.date().isoformat()}",
            f"Mock test result published: {row.title}",
            "Your score and faculty review are now available.",
            "SUCCESS", "/campus-placements",
        )
        count += 1
    await db.commit()
    return {"published": count}


RESULT_COLUMNS = ("roll_number", "attendance", "score", "review", "feedback", "weak_areas", "improvements")


async def import_results(
    db: AsyncSession, user: User, test_id: UUID, csv_text: Optional[str], xlsx_base64: Optional[str], preview_token: Optional[str]
) -> dict:
    row = await _test_in_scope(db, user, test_id)
    text = spreadsheet_csv(csv_text, xlsx_base64, 2000, 7)
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff"), newline=""))
    if not reader.fieldnames or not {"roll_number", "attendance"}.issubset(reader.fieldnames):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Use the mock test result CSV template.")
    participants = {
        (m.roll_number or "").upper(): p
        for p, m in (
            await db.execute(
                select(MockTestParticipant, StudentMembership)
                .join(
                    StudentMembership,
                    (StudentMembership.user_id == MockTestParticipant.user_id)
                    & (StudentMembership.institution_id == row.institution_id),
                )
                .where(MockTestParticipant.test_id == row.id)
            )
        ).all()
    }
    valid, errors, seen = [], [], set()
    for idx, raw in enumerate(reader, 2):
        roll = (raw.get("roll_number") or "").strip().upper()
        att = (raw.get("attendance") or "").strip().lower()
        score_raw = (raw.get("score") or "").strip()
        if not roll or roll not in participants:
            errors.append({"row": idx, "message": "Unknown roll number among accepted participants."})
            continue
        if roll in seen:
            errors.append({"row": idx, "message": "Duplicate roll number."})
            continue
        seen.add(roll)
        if att not in ("attended", "absent"):
            errors.append({"row": idx, "message": "Attendance must be attended or absent."})
            continue
        score = None
        if att == "absent":
            if score_raw:
                errors.append({"row": idx, "message": "Absent student cannot have a score."})
                continue
        elif score_raw != "":
            try:
                score = float(score_raw)
            except ValueError:
                errors.append({"row": idx, "message": "Score must be a number."})
                continue
            if score < 0 or score > row.max_score:
                errors.append({"row": idx, "message": f"Score must be between 0 and {row.max_score:g}."})
                continue
        valid.append({
            "row": idx,
            "roll_number": roll,
            "attendance": att,
            "score": score,
            "review": (raw.get("review") or "").strip() or None,
            "feedback": (raw.get("feedback") or "").strip() or None,
            "weak_areas": (raw.get("weak_areas") or "").strip() or None,
            "improvements": (raw.get("improvements") or "").strip() or None,
        })
    fp = hashlib.sha256(json.dumps([str(row.id), valid, errors], sort_keys=True).encode()).hexdigest()
    if preview_token is None:
        return {"preview_token": fp, "valid": valid, "errors": errors}
    if preview_token != fp or errors:
        raise HTTPException(status.HTTP_409_CONFLICT, "Preview again and fix all errors before importing.")
    for item in valid:
        p = participants[item["roll_number"]]
        p.status = item["attendance"]
        p.score = item["score"]
        p.review = item["review"]
        p.feedback = item["feedback"]
        p.weak_areas = item["weak_areas"]
        p.improvements = item["improvements"]
        db.add(
            MockTestAudit(
                test_id=row.id, participant_id=p.id, actor_id=user.id,
                action="bulk_import", new_values={"status": p.status, "score": p.score},
            )
        )
    await db.commit()
    return {"updated": len(valid)}


async def export_results(db: AsyncSession, user: User, test_id: UUID) -> str:
    row = await _test_in_scope(db, user, test_id)
    participants = await list_participants(db, user, test_id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["roll_number", "name", "branch", "batch", "status", "score", "max_score", "result_state", "review", "feedback", "weak_areas", "improvements"])
    for p in participants:
        writer.writerow([
            export_cell("roll_number", p["roll_number"]),
            export_cell("name", p["name"]),
            export_cell("branch", p["branch"]),
            export_cell("batch", p["batch"]),
            export_cell("status", p["status"]),
            export_cell("cgpa", p["score"]),
            export_cell("cgpa", p["max_score"]),
            export_cell("result_state", p["result_state"]),
            export_cell("review", p["review"]),
            export_cell("feedback", p["feedback"]),
            export_cell("weak_areas", p["weak_areas"]),
            export_cell("improvements", p["improvements"]),
        ])
    return buf.getvalue()


# ------------------------------------------------------------------ student

def _profile_ready_for_mock_test(user: User, profile: Optional[PlacementProfile]) -> tuple[bool, list]:
    """Students only need Essential Profile completion (not all 8 sections) to join mock tests.

    Existing records that already finished the full wizard (`completed_at`) remain eligible.
    """
    if profile is not None and profile.completed_at is not None:
        return True, []
    ess = essential_progress(user, profile)
    return ess["complete"], ess["missing"]


async def _student_in_audience(db: AsyncSession, test_row: MockTest, user_id: UUID, profile: Optional[PlacementProfile], roster: Optional[StudentRoster]) -> bool:
    aud = test_row.audience or {}
    kind = aud.get("kind") or ("eligible" if test_row.drive_id else "all")
    if test_row.drive_id:
        if kind == "registered":
            app = (await db.execute(select(PlacementApplication).where(
                PlacementApplication.drive_id == test_row.drive_id,
                PlacementApplication.user_id == user_id,
                PlacementApplication.status.in_(("interested", "shortlisted")),
            ))).scalar_one_or_none()
            return app is not None
        if kind == "eligible":
            res = (await db.execute(select(EligibilityResult).where(
                EligibilityResult.drive_id == test_row.drive_id,
                EligibilityResult.user_id == user_id,
            ).order_by(desc(EligibilityResult.criteria_version)).limit(1))).scalar_one_or_none()
            if res:
                return (res.override_result or res.result) == "eligible"
    if kind == "cohort":
        branches = [b.lower() for b in (aud.get("branches") or []) if b]
        batches = [int(b) for b in (aud.get("batches") or []) if b is not None]
        sections = [s.lower() for s in (aud.get("sections") or []) if s]
        if branches and (not profile or (profile.branch or "").lower() not in branches):
            return False
        if batches and (not profile or profile.graduation_year not in batches):
            return False
        if sections and (not roster or (roster.section or "").lower() not in sections):
            return False
    return True


async def my_tests(db: AsyncSession, user: User, drive_id: Optional[UUID] = None) -> list[dict]:
    if user.role == UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admin accounts do not take part in campus mock tests.")
    membership = (
        await db.execute(
            select(StudentMembership).where(StudentMembership.user_id == user.id, StudentMembership.status == "approved")
        )
    ).scalar_one_or_none()
    if not membership:
        return []
    profile = (await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user.id))).scalar_one_or_none()
    roster = (await db.execute(select(StudentRoster).where(StudentRoster.claimed_user_id == user.id))).scalar_one_or_none()
    profile_ready, missing_essential = _profile_ready_for_mock_test(user, profile)
    now = utcnow()
    stmt = select(MockTest).where(
        MockTest.institution_id == membership.institution_id,
        MockTest.status == "published",
    ).order_by(desc(MockTest.published_at))
    if drive_id is not None:
        stmt = stmt.where(MockTest.drive_id == drive_id)
    tests = (await db.execute(stmt)).scalars().all()
    mine = {
        p.test_id: p
        for p in (await db.execute(select(MockTestParticipant).where(MockTestParticipant.user_id == user.id))).scalars()
    }
    out = []
    for t in tests:
        if not await _student_in_audience(db, t, user.id, profile, roster):
            continue
        p = mine.get(t.id)
        p_out = None
        if p:
            published = p.result_state == "published"
            pct = round((p.score / t.max_score) * 100, 1) if published and p.score is not None and t.max_score else None
            p_out = {
                "status": p.status,
                "result_state": p.result_state,
                "score": p.score if published else None,
                "max_score": t.max_score,
                "percentage": pct,
                "review": p.review if published else None,
                "feedback": p.feedback if published else None,
                "weak_areas": p.weak_areas if published else None,
                "improvements": p.improvements if published else None,
                "published_at": _aware(p.published_at) if published else None,
            }
        out.append({
            "id": t.id,
            "drive_id": t.drive_id,
            "title": t.title,
            "description": t.description,
            "instructions": t.instructions,
            "attachment_url": t.attachment_url,
            "mode": t.mode,
            "start_at": _aware(t.start_at),
            "end_at": _aware(t.end_at),
            "duration_minutes": t.duration_minutes,
            "venue_or_link": t.venue_or_link,
            "max_score": t.max_score,
            "pass_score": t.pass_score,
            "accept_deadline": _aware(t.accept_deadline),
            "withdraw_deadline": _aware(t.withdraw_deadline),
            "essential_profile_complete": profile_ready,
            "missing_essential": missing_essential,
            "can_accept": bool(
                profile_ready
                and (p is None or p.status == "withdrawn")
                and (_aware(t.accept_deadline) is None or _aware(t.accept_deadline) > now)
            ),
            "participant": p_out,
        })
    return out


async def accept_test(db: AsyncSession, user: User, test_id: UUID) -> dict:
    membership = (
        await db.execute(
            select(StudentMembership).where(StudentMembership.user_id == user.id, StudentMembership.status == "approved")
        )
    ).scalar_one_or_none()
    t = await db.get(MockTest, test_id)
    if not membership or not t or t.institution_id != membership.institution_id or t.status != "published":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mock test not found.")
    profile = (await db.execute(select(PlacementProfile).where(PlacementProfile.user_id == user.id))).scalar_one_or_none()
    roster = (await db.execute(select(StudentRoster).where(StudentRoster.claimed_user_id == user.id))).scalar_one_or_none()
    if not await _student_in_audience(db, t, user.id, profile, roster):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Mock test not found.")
    profile_ready, missing_essential = _profile_ready_for_mock_test(user, profile)
    if not profile_ready:
        labels = ", ".join(item["label"] for item in missing_essential)
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Complete your Essential Placement Profile before joining this mock test. Missing: {labels}.",
        )
    now = utcnow()
    dl = _aware(t.accept_deadline)
    if dl is not None and dl <= now:
        raise HTTPException(status.HTTP_409_CONFLICT, "The acceptance deadline has passed.")
    existing = (
        await db.execute(
            select(MockTestParticipant).where(MockTestParticipant.test_id == t.id, MockTestParticipant.user_id == user.id)
        )
    ).scalar_one_or_none()
    if existing:
        if existing.status == "withdrawn":
            existing.status = "accepted"
            existing.accepted_at = now
            await db.commit()
        return {"test_id": t.id, "status": existing.status}
    row = MockTestParticipant(test_id=t.id, user_id=user.id, status="accepted", accepted_at=now)
    db.add(row)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
    return {"test_id": t.id, "status": "accepted"}
