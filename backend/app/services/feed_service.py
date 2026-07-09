"""Per-user job feed: rank the jobs the pipeline already collected against a
candidate's stored preferences + resume skills.

Scores live on each request (no persistence) — cheap at small scale, since
`keyword_score` is pure in-memory CPU. If this ever needs to scale, the same
logic can be moved into the pipeline to precompute and store scores; nothing
here depends on that.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.candidate import Candidate
from app.models.job import Job
from app.models.resume import Resume
from app.schemas.feed import FeedResponse
from app.schemas.search import JobResult
from app.services.score_service import keyword_score


def _resume_skills(resume: Resume | None) -> list[str]:
    if resume is None or not resume.parsed_content:
        return []
    return [
        s.get("name", "")
        for s in resume.parsed_content.get("skills", [])
        if s.get("name")
    ]


async def get_feed(
    db: AsyncSession,
    user_id: uuid.UUID,
    min_score: int = 0,
    limit: int = 20,
    offset: int = 0,
) -> FeedResponse:
    """Rank all collected jobs for the given user. Returns an empty feed if the
    user has no candidate profile or no preferences yet (e.g. pre-onboarding)."""
    candidate = await db.get(Candidate, user_id)
    if candidate is None:
        return FeedResponse(total=0, results=[])

    search_terms = list(candidate.desired_role or []) + list(candidate.tech_stack or [])
    if not search_terms:
        return FeedResponse(total=0, results=[])

    resume = await db.get(Resume, candidate.source_resume_id) if candidate.source_resume_id else None
    skills = _resume_skills(resume)

    jobs = (
        await db.execute(select(Job).options(selectinload(Job.company)))
    ).scalars().all()

    ranked = sorted(
        (
            (keyword_score(job.title, job.description or "", search_terms, skills), job)
            for job in jobs
        ),
        key=lambda pair: pair[0],
        reverse=True,
    )
    ranked = [pair for pair in ranked if pair[0] >= min_score]

    page = ranked[offset : offset + limit]
    results = [
        JobResult(
            job_id=job.job_id,
            title=job.title,
            company_name=job.company.name,
            location=job.location,
            url=job.url,
            score=score,
        )
        for score, job in page
    ]
    return FeedResponse(total=len(ranked), results=results)
