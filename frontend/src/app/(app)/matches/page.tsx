'use client'

import { Bookmark, Frown } from 'lucide-react'
import { useEffect, useState } from 'react'

import { ApiError } from '@/lib/api/client'
import { getFeed, type FeedResponse } from '@/lib/api/jobs'
import { cn } from '@/lib/utils'

/** Circular ring gauge — green arc for strong matches, violet otherwise. */
function ScoreGauge({ score }: { score: number }) {
  const color = score >= 80 ? 'text-brand-emerald' : 'text-brand-violet'
  const arc = 'M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831'
  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 36 36">
        <path className="text-brand-border" d={arc} fill="none" stroke="currentColor" strokeWidth="3" />
        <path
          className={color}
          d={arc}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray={`${score}, 100`}
          strokeLinecap="round"
        />
      </svg>
      <span className={cn('absolute inset-0 flex items-center justify-center font-mono text-sm font-medium', color)}>
        {score}
      </span>
    </div>
  )
}

function MatchCard({
  score,
  title,
  company,
  location,
  url,
}: {
  score: number
  title: string
  company: string
  location: string | null
  url: string
}) {
  const high = score >= 80
  return (
    <article
      className={cn(
        'flex flex-col items-start gap-4 rounded-xl bg-white p-6 shadow-sm transition-all duration-300 hover:shadow-md sm:flex-row',
        high
          ? 'border-y border-r border-l-4 border-brand-border border-l-brand-emerald'
          : 'border border-brand-border',
        score < 60 && 'opacity-80',
      )}
    >
      <ScoreGauge score={score} />

      <div className="flex w-full flex-1 flex-col gap-1">
        <h3 className="font-display text-[20px] font-bold leading-tight text-brand-ink">{title}</h3>
        <p className="text-sm text-brand-muted">
          {company}
          {location ? ` • ${location}` : ''}
        </p>
        <p className="mt-2 text-sm italic text-brand-muted/80">Open to see the full description</p>
      </div>

      <div className="flex w-full shrink-0 items-center justify-end gap-2 border-t border-brand-border pt-4 sm:w-auto sm:flex-col sm:border-t-0 sm:pt-0">
        <button
          aria-label="Save job"
          className="rounded-full p-2 text-brand-muted transition-colors hover:bg-brand-surface hover:text-brand-violet"
        >
          <Bookmark className="h-5 w-5" />
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            'w-full rounded-full px-5 py-2 text-center font-semibold transition-colors sm:w-auto',
            high
              ? 'bg-brand-coral text-white hover:bg-brand-coral-dark'
              : 'border border-brand-border bg-brand-surface text-brand-ink hover:bg-brand-border/50',
          )}
        >
          Open
        </a>
      </div>
    </article>
  )
}

function SkeletonCard() {
  return (
    <div className="flex animate-pulse items-start gap-4 rounded-xl border border-brand-border bg-white p-6 shadow-sm">
      <div className="h-16 w-16 shrink-0 rounded-full bg-brand-surface" />
      <div className="flex flex-1 flex-col gap-3 pt-1">
        <div className="h-5 w-3/4 rounded bg-brand-surface" />
        <div className="h-4 w-1/2 rounded bg-brand-border/60" />
        <div className="mt-3 h-3 w-1/4 rounded bg-brand-border/60" />
      </div>
      <div className="h-10 w-24 shrink-0 rounded-full bg-brand-surface" />
    </div>
  )
}

/** Filter groups the design shows but the feed endpoint doesn't support yet. */
function DisabledFilterGroup({ label, options }: { label: string; options: string[] }) {
  return (
    <div className="flex flex-col gap-2 border-t border-brand-border pt-4 opacity-50">
      <span className="text-sm font-semibold text-brand-ink">{label}</span>
      {options.map((o) => (
        <label key={o} className="flex cursor-not-allowed items-center gap-2 text-sm text-brand-muted">
          <input type="checkbox" disabled className="h-4 w-4 rounded border-brand-border" />
          {o}
        </label>
      ))}
    </div>
  )
}

export default function MatchesPage() {
  const [minScore, setMinScore] = useState(50)
  const [feed, setFeed] = useState<FeedResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Debounced so dragging the slider doesn't fire a request per step.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    const t = setTimeout(() => {
      getFeed({ min_score: minScore, limit: 50 })
        .then((data) => !cancelled && setFeed(data))
        .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : 'Something went wrong'))
        .finally(() => !cancelled && setLoading(false))
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [minScore])

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-brand-border pb-6 md:flex-row md:items-end">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-brand-ink">
            {feed ? feed.total : '—'} matches
          </h1>
          <div className="mt-3 flex items-center gap-2">
            <span className="rounded-full bg-brand-surface px-3 py-1 font-mono text-[11px] uppercase tracking-wide text-brand-muted">
              Ranked by fit
            </span>
            <span className="rounded-full bg-brand-surface px-3 py-1 font-mono text-[11px] uppercase tracking-wide text-brand-muted">
              Live feed
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label className="text-sm text-brand-muted">Sort by:</label>
          <select
            disabled
            className="cursor-not-allowed rounded-lg border border-brand-border bg-white px-3 py-2 text-sm text-brand-muted opacity-60"
          >
            <option>Best match</option>
          </select>
        </div>
      </div>

      {/* Two-column: filters + feed */}
      <div className="flex flex-col items-start gap-8 lg:flex-row">
        <aside className="sticky top-8 flex w-full shrink-0 flex-col gap-4 rounded-xl border border-brand-border bg-white p-6 shadow-sm lg:w-64">
          <h2 className="border-b border-brand-border pb-3 font-display text-xl font-bold text-brand-ink">
            Filters
          </h2>

          {/* Minimum score — the one live control */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-brand-ink">Minimum Score</span>
              <span className="rounded bg-brand-surface px-2 py-1 font-mono text-sm font-medium text-brand-violet">
                {minScore}+
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-gradient-to-r from-red-400 via-brand-coral to-brand-emerald [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-brand-violet [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow"
            />
          </div>

          <DisabledFilterGroup label="Work Mode" options={['Remote', 'Hybrid', 'Onsite']} />
          <DisabledFilterGroup label="Source" options={['Greenhouse', 'Lever', 'Ashby']} />
        </aside>

        {/* Feed */}
        <div className="flex flex-1 flex-col gap-4">
          {loading && [0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}

          {error && <p className="text-sm text-red-600">{error}</p>}

          {!loading && !error && feed && feed.results.length === 0 && (
            <div className="mt-4 flex flex-col items-center justify-center border-t border-dashed border-brand-border py-16 text-center">
              <Frown className="mb-3 h-12 w-12 text-brand-border" />
              <h3 className="font-display text-xl font-bold text-brand-ink">End of the line</h3>
              <p className="mt-1 max-w-sm text-sm text-brand-muted">
                No matches above this score. Lower the minimum score to see more opportunities.
              </p>
            </div>
          )}

          {!loading &&
            !error &&
            feed?.results.map((job) => (
              <MatchCard
                key={job.job_id}
                score={job.score}
                title={job.title}
                company={job.company_name}
                location={job.location}
                url={job.url}
              />
            ))}
        </div>
      </div>
    </div>
  )
}
