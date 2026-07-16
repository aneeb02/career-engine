import { apiRequest, buildQuery } from './client'

/** Mirrors the backend `EvaluationResponse` schema — an LLM fit analysis. */
export type Evaluation = {
  id: string
  job_id: string
  resume_id: string
  match_score: number
  strengths: string[]
  weaknesses: string[]
  recommendations: string[]
  created_at: string
}

/**
 * Fetch an existing evaluation for a (job, resume) pair.
 * Throws `ApiError(404)` if it hasn't been run yet.
 */
export function getEvaluation(jobId: string, resumeId: string): Promise<Evaluation> {
  return apiRequest<Evaluation>(`/evaluations/${jobId}${buildQuery({ resume_id: resumeId })}`)
}

/**
 * Run the LLM deep evaluation for a (job, resume) pair — or return the cached one
 * if it already exists. Slow: this makes an LLM call, so drive it with a loading state.
 */
export function createEvaluation(body: {
  job_id: string
  resume_id: string
}): Promise<Evaluation> {
  return apiRequest<Evaluation>('/evaluations', { method: 'POST', body })
}
