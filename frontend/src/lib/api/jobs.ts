import { apiRequest, buildQuery } from './client'
import type { JobResult } from './search'

/** Mirrors the backend `JobDetail` schema. */
export type JobDetail = {
  job_id: string
  title: string
  company_name: string
  location: string | null
  url: string
  description: string | null
  salary_min: number | null
  salary_max: number | null
  source_name: string
}

/** Mirrors the backend `JobListResponse` schema. */
export type JobListResponse = {
  total: number
  results: JobDetail[]
}

/** List fetched jobs, with optional company/title substring filters + paging. */
export function listJobs(params?: {
  company?: string
  title?: string
  limit?: number
  offset?: number
}): Promise<JobListResponse> {
  return apiRequest<JobListResponse>(`/jobs${buildQuery(params)}`)
}

/**
 * Fetch a single job by id. The backend backfills a missing description
 * (Greenhouse) on demand, so this may be slightly slower on first open.
 */
export function getJob(jobId: string): Promise<JobDetail> {
  return apiRequest<JobDetail>(`/jobs/${jobId}`)
}

/** Mirrors the backend `FeedResponse` schema — the current user's ranked feed. */
export type FeedResponse = {
  total: number
  results: JobResult[]
}

/**
 * The current user's ranked job feed: the jobs the pipeline already collected,
 * scored live against their stored preferences + resume. No search to run.
 */
export function getFeed(params?: {
  min_score?: number
  limit?: number
  offset?: number
}): Promise<FeedResponse> {
  return apiRequest<FeedResponse>(`/jobs/feed${buildQuery(params)}`)
}
