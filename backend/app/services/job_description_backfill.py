"""Resumable database backfill for temporary job-description plain text."""

from dataclasses import dataclass

from sqlalchemy import Text, bindparam, cast, func, select, update
from sqlalchemy.dialects.postgresql import JSON, JSONB
from sqlalchemy.ext.asyncio import AsyncSession

from app.job_description import (
    PLAIN_TEXT_KEY,
    normalize_job_description_text,
    stored_plain_text,
)
from app.models.job import Job


@dataclass(frozen=True)
class DescriptionTextBackfillStats:
    scanned: int = 0
    eligible: int = 0
    skipped_existing: int = 0
    skipped_empty: int = 0
    last_id: int = 0


def _merge_update_statement():
    jobs = Job.__table__
    existing = func.coalesce(cast(jobs.c.parsed_desc, JSONB), cast({}, JSONB))
    incoming = func.jsonb_build_object(
        PLAIN_TEXT_KEY,
        bindparam("plain_text_value", type_=Text()),
    )
    return (
        update(jobs)
        .where(jobs.c.id == bindparam("target_id"))
        .values(parsed_desc=cast(existing.op("||")(incoming), JSON))
    )


async def backfill_job_description_text(
    db: AsyncSession,
    *,
    batch_size: int = 500,
    after_id: int = 0,
    limit: int | None = None,
    force: bool = False,
    dry_run: bool = False,
) -> DescriptionTextBackfillStats:
    """Backfill plain text from stored HTML in keyset-paginated batches.

    ``eligible`` is the number of rows that would be changed; in dry-run mode
    no updates are issued. Each real batch commits independently, so rerunning
    after an interruption resumes safely with the default skip behavior.
    """
    if batch_size < 1:
        raise ValueError("batch_size must be positive")
    if after_id < 0:
        raise ValueError("after_id must be nonnegative")
    if limit is not None and limit < 1:
        raise ValueError("limit must be positive")

    scanned = eligible = skipped_existing = skipped_empty = 0
    cursor = after_id
    merge_update = _merge_update_statement()

    while limit is None or scanned < limit:
        page_size = batch_size if limit is None else min(batch_size, limit - scanned)
        rows = (
            await db.execute(
                select(Job.id, Job.description, Job.parsed_desc)
                .where(Job.id > cursor, Job.description.is_not(None))
                .order_by(Job.id)
                .limit(page_size)
            )
        ).all()
        if not rows:
            break

        cursor = rows[-1].id
        scanned += len(rows)
        updates: list[dict[str, object]] = []

        for row in rows:
            if not force and stored_plain_text(row.parsed_desc):
                skipped_existing += 1
                continue
            plain_text = normalize_job_description_text(html=row.description)
            if not plain_text:
                skipped_empty += 1
                continue
            updates.append({"target_id": row.id, "plain_text_value": plain_text})

        eligible += len(updates)
        if not dry_run:
            if updates:
                await db.execute(merge_update, updates)
            await db.commit()

    if dry_run:
        await db.rollback()

    return DescriptionTextBackfillStats(
        scanned=scanned,
        eligible=eligible,
        skipped_existing=skipped_existing,
        skipped_empty=skipped_empty,
        last_id=cursor,
    )
