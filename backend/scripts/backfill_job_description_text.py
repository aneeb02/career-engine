"""Backfill canonical plain text from existing ``jobs.description`` HTML."""

import argparse
import asyncio
import sys
from pathlib import Path

sys.path.append(str(Path(__file__).parent.parent))

from app.database import AsyncSessionLocal, engine
from app.services.job_description_backfill import backfill_job_description_text


def _positive_int(value: str) -> int:
    parsed = int(value)
    if parsed < 1:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return parsed


def _nonnegative_int(value: str) -> int:
    parsed = int(value)
    if parsed < 0:
        raise argparse.ArgumentTypeError("must be a nonnegative integer")
    return parsed


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--batch-size", type=_positive_int, default=500)
    parser.add_argument("--after-id", type=_nonnegative_int, default=0)
    parser.add_argument("--limit", type=_positive_int)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    return parser


async def _run(args: argparse.Namespace) -> None:
    try:
        async with AsyncSessionLocal() as db:
            stats = await backfill_job_description_text(
                db,
                batch_size=args.batch_size,
                after_id=args.after_id,
                limit=args.limit,
                force=args.force,
                dry_run=args.dry_run,
            )
    finally:
        await engine.dispose()

    action = "would update" if args.dry_run else "updated"
    print(
        f"Done — scanned={stats.scanned} {action}={stats.eligible} "
        f"skipped_existing={stats.skipped_existing} "
        f"skipped_empty={stats.skipped_empty} last_id={stats.last_id}"
    )


if __name__ == "__main__":
    asyncio.run(_run(_parser().parse_args()))
