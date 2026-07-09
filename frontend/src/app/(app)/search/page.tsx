'use client'

import { ArrowRight, Loader2, Sparkles, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { ApiError } from '@/lib/api/client'
import { runSearch, type SearchRunResponse } from '@/lib/api/search'

const LABEL = 'font-mono text-[11px] uppercase tracking-wide text-brand-muted'

// TEMP: resume selection belongs to the onboarding flow (separate work in
// progress). Until a `GET /resumes` endpoint exists, we point at the seeded
// test resume so this screen is runnable end-to-end. Replace with a real
// resume fetch + selector once onboarding lands.
const TEST_RESUME = { id: '72e0c52e-3f9d-42a5-a5d6-9bee8e0e16d2', name: 'my_cv.pdf' }

export default function SearchPage() {
  const router = useRouter()
  const [terms, setTerms] = useState<string[]>(['Machine Learning', 'Backend', 'AI Engineer'])
  const [input, setInput] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SearchRunResponse | null>(null)

  function addTerm() {
    const t = input.trim()
    if (t && !terms.includes(t)) setTerms([...terms, t])
    setInput('')
  }

  function removeTerm(term: string) {
    setTerms(terms.filter((t) => t !== term))
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      addTerm()
    } else if (e.key === 'Backspace' && !input && terms.length) {
      removeTerm(terms[terms.length - 1])
    }
  }

  async function handleRun() {
    if (!terms.length) {
      setError('Add at least one search term.')
      return
    }
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      const res = await runSearch({ search_terms: terms, resume_id: TEST_RESUME.id })
      setResult(res)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="max-w-2xl">
      <h1 className="font-display text-3xl font-bold text-brand-ink">Run a New Pipeline</h1>
      <p className="mt-1 text-brand-muted">Find your matches.</p>

      <div className="mt-8 rounded-xl border border-brand-border bg-white p-6 shadow-sm">
        {/* Search terms */}
        <label className={LABEL}>Search Terms</label>
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-brand-border bg-white px-3 py-2 focus-within:border-brand-violet focus-within:ring-2 focus-within:ring-brand-violet/25">
          {terms.map((term) => (
            <span
              key={term}
              className="flex items-center gap-1 rounded-full bg-brand-surface px-3 py-1 text-sm text-brand-ink"
            >
              {term}
              <button
                type="button"
                onClick={() => removeTerm(term)}
                aria-label={`Remove ${term}`}
                className="text-brand-muted hover:text-brand-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={addTerm}
            placeholder={terms.length ? 'Add a term…' : 'e.g. Machine Learning'}
            className="min-w-[8rem] flex-1 bg-transparent py-1 text-sm outline-none placeholder:text-brand-muted/60"
          />
        </div>
        <p className="mt-1.5 text-xs text-brand-muted">Keywords we score jobs against.</p>

        {/* Active resume */}
        <div className="mt-6 flex items-center justify-between">
          <label className={LABEL}>Active Resume</label>
          <Link href="/documents" className="text-xs text-brand-violet hover:underline">
            manage documents
          </Link>
        </div>
        <div className="mt-2 rounded-lg border border-brand-border bg-brand-surface px-4 py-3 text-sm text-brand-ink">
          {TEST_RESUME.name}
        </div>

        {/* Run */}
        {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
        <button
          onClick={handleRun}
          disabled={running}
          className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-coral font-semibold text-white shadow-md transition-colors hover:bg-brand-coral-dark disabled:opacity-70"
        >
          {running ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Running pipeline… this can take a moment
            </>
          ) : (
            <>
              Run pipeline
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </button>
      </div>

      {/* Result */}
      {result && (
        <div className="mt-6 rounded-xl border border-brand-border bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-brand-emerald">
            <Sparkles className="h-5 w-5" />
            <span className="font-semibold text-brand-ink">
              Scored {result.total_jobs_scored} jobs
            </span>
          </div>
          <p className="mt-1 text-sm text-brand-muted">Ready to review and tailor applications.</p>
          <button
            onClick={() => router.push(`/matches?session=${result.session_id}`)}
            className="mt-4 flex items-center gap-2 rounded-full bg-brand-violet px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-violet-dark"
          >
            View matches
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  )
}
