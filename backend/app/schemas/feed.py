from pydantic import BaseModel

from app.schemas.search import JobResult


class FeedResponse(BaseModel):
    """A page of ranked jobs for the current user's feed."""

    total: int
    results: list[JobResult]
