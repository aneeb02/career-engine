'use client'

import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Brain,
  Building2,
  Check,
  Lightbulb,
  Loader2,
  MapPin,
} from 'lucide-react'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'

import { ApiError } from '@/lib/api/client'
import { createEvaluation, getEvaluation, type Evaluation } from '@/lib/api/evaluations'
import { getJob, type JobDetail } from '@/lib/api/jobs'
import { cn } from '@/lib/utils'

// TEMP: resume selection is onboarding's domain (no GET /resumes yet). Use the
// seeded test resume so evaluation runs end-to-end. Swap when onboarding lands.
const TEST_RESUME_ID = '72e0c52e-3f9d-42a5-a5d6-9bee8e0e16d2'

type EvalState = 'checking' | 'idle' | 'running' | 'done' | 'error'

/** Big circular match gauge for the analysis panel. */
function MatchGauge({ score }: { score: number }) {
  const color = score >= 80 ? 'text-brand-emerald' : score >= 60 ? 'text-brand-violet' : 'text-brand-coral'
  const arc = 'M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831'
  return (
    <div className="relative flex h-32 w-32 items-center justify-center">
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
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn('font-display text-4xl font-extrabold leading-none', color)}>{score}</span>
        <span className="mt-1 font-mono text-[11px] uppercase tracking-wide text-brand-muted">Match</span>
      </div>
    </div>
  )
}

function Pill({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-surface px-3 py-1 font-mono text-[11px] uppercase tracking-wide text-brand-muted">
      <Icon className="h-3.5 w-3.5" />
      {children}
    </span>
  )
}

export default function JobPage() {
  const { id } = useParams<{ id: string }>()

  const [job, setJob] = useState<JobDetail | null>(null)
  const [jobError, setJobError] = useState<string | null>(null)

  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [evalState, setEvalState] = useState<EvalState>('checking')
  const [evalError, setEvalError] = useState<string | null>(null)

  // Load the job + any existing evaluation.
  useEffect(() => {
    let cancelled = false
    getJob(id)
      .then((j) => !cancelled && setJob(j))
      .catch((e) => !cancelled && setJobError(e instanceof ApiError ? e.message : 'Failed to load job'))

    getEvaluation(id, TEST_RESUME_ID)
      .then((e) => {
        if (cancelled) return
        setEvaluation(e)
        setEvalState('done')
      })
      .catch((e) => {
        if (cancelled) return
        // 404 just means "not analyzed yet" — show the prompt.
        setEvalState(e instanceof ApiError && e.status === 404 ? 'idle' : 'idle')
      })
    return () => {
      cancelled = true
    }
  }, [id])

  async function runAnalysis() {
    setEvalState('running')
    setEvalError(null)
    try {
      const e = await createEvaluation({ job_id: id, resume_id: TEST_RESUME_ID })
      setEvaluation(e)
      setEvalState('done')
    } catch (e) {
      setEvalError(e instanceof ApiError ? e.message : 'Analysis failed')
      setEvalState('error')
    }
  }

  if (jobError) return <p className="text-sm text-red-600">{jobError}</p>
  if (!job) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-brand-violet" />
      </div>
    )
  }

  return (
    <div>
      {/* Header band */}
      <header className="mb-8 border-b border-brand-border pb-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Pill icon={Building2}>{job.company_name}</Pill>
              {job.location && <Pill icon={MapPin}>{job.location}</Pill>}
              <Pill icon={Building2}>Source: {job.source_name}</Pill>
            </div>
            <h1 className="font-display text-4xl font-bold leading-tight text-brand-ink">{job.title}</h1>
            <a
              href={job.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-2 inline-flex items-center font-medium text-brand-violet hover:underline"
            >
              View original posting
              <ArrowUpRight className="ml-1 h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </a>
          </div>
          <button className="flex shrink-0 items-center gap-2 rounded-full bg-brand-coral px-5 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-coral-dark">
            <Bookmark className="h-4 w-4" />
            Save Role
          </button>
        </div>
      </header>

      {/* Two-column: description + AI analysis */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Description */}
        <div className="lg:col-span-8">
          <div className="rounded-2xl border border-brand-border bg-white p-8 shadow-sm">
            <h2 className="font-display text-2xl font-bold text-brand-ink">About the Role</h2>
            {job.description ? (
              <p className="mt-4 whitespace-pre-line text-brand-muted">{job.description}</p>
            ) : (
              <p className="mt-4 text-brand-muted">No description available for this posting.</p>
            )}
          </div>
        </div>

        {/* AI analysis panel */}
        <div className="lg:col-span-4 lg:sticky lg:top-8">
          <div className="rounded-2xl border border-brand-border border-t-4 border-t-brand-violet bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center gap-2 border-b border-brand-border pb-3">
              <Brain className="h-5 w-5 text-brand-violet" />
              <h3 className="font-display text-xl font-bold text-brand-ink">AI Match Analysis</h3>
            </div>

            {evalState === 'checking' && (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-brand-violet" />
              </div>
            )}

            {evalState === 'idle' && (
              <div className="py-2 text-center">
                <p className="text-sm text-brand-muted">
                  Get an AI breakdown of how well your resume fits this role.
                </p>
                <button
                  onClick={runAnalysis}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-brand-violet py-2.5 font-semibold text-white hover:bg-brand-violet-dark"
                >
                  <Brain className="h-4 w-4" />
                  Analyze with AI
                </button>
              </div>
            )}

            {evalState === 'running' && (
              <div className="flex flex-col items-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-brand-violet" />
                <p className="mt-3 text-sm text-brand-muted">Analyzing your fit…</p>
              </div>
            )}

            {evalState === 'error' && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                <p className="text-sm font-semibold text-red-700">Analysis unavailable</p>
                <p className="mt-1 text-xs text-red-600">{evalError}</p>
                <button onClick={runAnalysis} className="mt-3 text-sm font-medium text-brand-violet hover:underline">
                  Try again
                </button>
              </div>
            )}

            {evalState === 'done' && evaluation && (
              <div className="flex flex-col gap-5">
                <div className="flex justify-center">
                  <MatchGauge score={evaluation.match_score} />
                </div>

                {evaluation.strengths.length > 0 && (
                  <div>
                    <h4 className="mb-2 flex items-center gap-1.5 font-semibold text-brand-ink">
                      <Check className="h-4 w-4 text-brand-emerald" />
                      Strengths
                    </h4>
                    <ul className="space-y-1.5">
                      {evaluation.strengths.map((s, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-brand-muted">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-emerald" />
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {evaluation.weaknesses.length > 0 && (
                  <div>
                    <h4 className="mb-2 flex items-center gap-1.5 font-semibold text-brand-ink">
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                      Gaps to address
                    </h4>
                    <ul className="space-y-1.5">
                      {evaluation.weaknesses.map((w, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-brand-muted">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                          {w}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {evaluation.recommendations.length > 0 && (
                  <div className="rounded-xl border border-brand-violet/20 bg-brand-violet/5 p-4">
                    <h4 className="mb-2 flex items-center gap-1.5 font-semibold text-brand-violet">
                      <Lightbulb className="h-4 w-4" />
                      How to improve your fit
                    </h4>
                    <ul className="space-y-1.5">
                      {evaluation.recommendations.map((r, i) => (
                        <li key={i} className="text-sm text-brand-muted">
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="border-t border-brand-border pt-4">
                  <button className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-coral py-2.5 font-semibold text-white hover:bg-brand-coral-dark">
                    Tailor my CV
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
