import { apiRequest, buildQuery } from './client'

/** Mirrors the backend `JobResult` schema (a ranked search hit). */
export type JobResult = {
  job_id: string
  title: string
  company_name: string
  location: string | null
  url: string
  score: number
}

/** Mirrors the backend `SearchRunResponse` schema. */
export type SearchRunResponse = {
  session_id: string
  total_jobs_scored: number
}

/** Mirrors the backend `SearchResultsResponse` schema. */
export type SearchResultsResponse = {
  session_id: string
  total: number
  results: JobResult[]
}

/**
 * Kick off a search: the backend fetches + scores jobs for a resume against the
 * given search terms and returns the session id to read results from.
 *
 * NOTE: this runs the full pipeline synchronously on the backend and can take
 * a while (seconds) — drive it with a loading state, not a fire-and-forget.
 */
export function runSearch(body: {
  search_terms: string[]
  resume_id: string
}): Promise<SearchRunResponse> {
  return apiRequest<SearchRunResponse>('/search/run', { method: 'POST', body })
}

/** Fetch ranked results for a search session, filtered by minimum score + paged. */
export function getSearchResults(
  sessionId: string,
  params?: { min_score?: number; limit?: number; offset?: number },
): Promise<SearchResultsResponse> {
  return apiRequest<SearchResultsResponse>(
    `/search/${sessionId}/results${buildQuery(params)}`,
  )
}
