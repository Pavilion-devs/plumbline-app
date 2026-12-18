import { browserStore } from './browser-store';

export type Direction = 'Supports' | 'Contradicts' | 'Neutral';
export type EvidenceClass = 'Commitment' | 'Past behavior' | 'Preference' | 'Compliment';
export type ModelId = 'openai/gpt-oss-20b' | 'openai/gpt-oss-120b';

export type Score = {
  mean: number;
  lower: number;
  upper: number;
  evidence_count: number;
  interview_count: number;
  insufficient: boolean;
};

export type Hypothesis = {
  id: string;
  ordinal: number;
  statement: string;
  prediction: string;
  confidence: number;
  locked: boolean;
  sealed_seq: number | null;
  score: Score;
  score_excluding_disputed: Score | null;
};

export type Interview = {
  id: string;
  label: string;
  status: string;
  created_at: string;
  updated_at: string;
  word_count: number;
  malformed_lines: number;
  redaction_count: number;
  analysis_mode: string;
  rejected_quotes: number;
};

export type Claim = {
  id: string;
  interview_id: string;
  interview_label: string;
  hypothesis_id: string;
  hypothesis: string;
  turn_idx: number;
  speaker: string;
  quote: string;
  quote_start: number;
  quote_end: number;
  label: string;
  kind: EvidenceClass;
  direction: Direction;
  weight: number;
  review: 'pending' | 'accepted' | 'disputed';
  reason: string | null;
};

export type DroppedQuote = {
  id: string;
  interview_id: string;
  interview_label: string;
  hypothesis_id: string | null;
  turn_idx: number | null;
  quote: string;
  reason: string;
  created_at: string;
};

export type Critique = {
  model: string;
  mode: string;
  competing_explanation: string;
  strongest_countercase: string;
  fragile_assumptions: string[];
  disconfirming_experiment: string;
  next_question: string;
  created_at: string;
};

export type ReplayMeta = {
  captured_at: string;
  provider: string;
  extractor_model: string;
  critic_model: string;
  total_calls: number;
  total_tokens_in: number;
  total_tokens_out: number;
  total_latency_ms: number;
};

export type Turn = {
  interview_id: string;
  idx: number;
  speaker: string;
  body: string;
  is_question: boolean;
  label: string;
};

export type Project = {
  id: string;
  name: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
  retention_until: string;
  sealed: boolean;
  seal_head: string;
  seal_seq: number;
  chain_status: { verified: boolean; entries: number; reason: string };
  change_mind: string;
  critique: Critique | null;
  replay_meta: ReplayMeta | null;
  next_question: {
    hypothesis_id: string;
    hypothesis: string;
    gap: string;
    question: string;
    source: string;
    note: string;
  } | null;
  hypotheses: Hypothesis[];
  interviews: Interview[];
  claims: Claim[];
  dropped_quotes: DroppedQuote[];
  turns: Turn[];
  bias_audit: {
    leading_turns: { interview_id: string; turn_idx: number; label: string }[];
    pitch_turns: { interview_id: string; turn_idx: number; label: string }[];
    founder_word_ratio: number;
  };
};

export type ProjectCard = Pick<
  Project,
  'id' | 'name' | 'is_sample' | 'created_at' | 'updated_at' | 'retention_until' | 'sealed'
> & {
  interview_count: number;
  claim_count: number;
};

export type Job = {
  id: string;
  status: string;
  stage: string;
  attempts: number;
  last_error: string | null;
  interview_status: string;
};

export type Health = {
  ok: boolean;
  storage: string;
  models: ModelId[];
  server_groq_configured: boolean;
  replay_available: boolean;
};

export type LlmCall = {
  provider: string;
  model: string;
  role: string;
  tokens_in: number;
  tokens_out: number;
  latency_ms: number;
  created_at: string;
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => ({ error: 'The server returned an unreadable response.' }));
  if (!response.ok) {
    throw Object.assign(new Error(result.error || `Request failed (${response.status})`), {
      status: response.status,
      pending: result.pending,
    });
  }
  return result as T;
}

let browserMode = false;

const post = <T,>(path: string, data?: unknown, headers?: HeadersInit) =>
  request<T>(path, { method: 'POST', headers, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  health: async () => {
    const h = await request<Health>('/api/health');
    browserMode = h.storage === 'vercel-browser';
    return h;
  },
  session: () => (browserMode ? browserStore.session() : request<{ guest: boolean; email?: string; expires_at?: string }>('/api/session')),
  startSession: () => (browserMode ? browserStore.startSession() : post<{ guest: boolean; expires_at: string }>('/api/session')),
  magicLink: (email: string) => (browserMode ? browserStore.magicLink() : post<{ sent: boolean; message: string }>('/api/auth/magic-link', { email })),
  endSession: () => (browserMode ? browserStore.endSession() : request<void>('/api/session', { method: 'DELETE' })),
  projects: () => (browserMode ? browserStore.projects() : request<{ projects: ProjectCard[] }>('/api/projects')),
  createProject: (name: string) => (browserMode ? browserStore.createProject(name) : post<{ project: Project }>('/api/projects', { name })),
  sample: () => (browserMode ? browserStore.sample() : post<{ project: Project }>('/api/projects/sample')),
  project: (id: string) => (browserMode ? browserStore.project(id) : request<{ project: Project }>(`/api/projects/${id}`)),
  addHypotheses: (id: string, hypotheses: { statement: string; prediction: string; confidence: number }[]) =>
    browserMode ? browserStore.addHypotheses(id, hypotheses) : post<{ project: Project }>(`/api/projects/${id}/hypotheses`, { hypotheses }),
  seal: (id: string) =>
    browserMode
      ? browserStore.seal(id)
      : post<{ seal: { seq: number; head: string; created_at: string; count: number }; project: Project }>(`/api/projects/${id}/seal`),
  preview: (text: string) =>
    browserMode
      ? browserStore.preview(text)
      : post<{
          redacted_text: string;
          redactions: number;
          turns: Pick<Turn, 'idx' | 'speaker' | 'body' | 'is_question'>[];
          malformed_lines: number;
          words: number;
        }>('/api/transcripts/preview', { text }),
  addInterview: (
    id: string,
    payload: {
      label: string;
      text: string;
      key: string;
      model: ModelId;
      useLocal: boolean;
      plantFakeQuote: boolean;
      freeTierConfirmed: boolean;
      idempotencyKey: string;
    },
  ) =>
    browserMode
      ? browserStore.addInterview(id, payload)
      : post<{ interview: Interview; job_id: string }>(
          `/api/projects/${id}/interviews`,
          {
            label: payload.label,
            text: payload.text,
            consent: true,
            model: payload.model,
            use_local: payload.useLocal,
            plant_fake_quote: payload.plantFakeQuote,
            free_tier_confirmed: payload.freeTierConfirmed,
          },
          {
            'idempotency-key': payload.idempotencyKey,
            ...(payload.key ? { 'x-groq-api-key': payload.key } : {}),
          },
        ),
  runCritique: (id: string, key: string, freeTierConfirmed: boolean) =>
    browserMode
      ? browserStore.runCritique(id, key, freeTierConfirmed)
      : post<{ project: Project }>(
          `/api/projects/${id}/critique`,
          { free_tier_confirmed: freeTierConfirmed },
          key ? { 'x-groq-api-key': key } : undefined,
        ),
  job: (id: string) => (browserMode ? browserStore.job(id) : request<Job>(`/api/jobs/${id}`)),
  review: (id: string, status: 'pending' | 'accepted' | 'disputed', reason?: string, direction?: Direction) =>
    browserMode ? browserStore.review(id, status, reason, direction) : post<{ ok: boolean }>(`/api/claims/${id}/review`, { status, reason, direction }),
  memo: (id: string) => (browserMode ? browserStore.memo(id) : request<{ markdown: string }>(`/api/projects/${id}/memo`)),
  saveMind: (id: string, change_mind: string) =>
    browserMode ? browserStore.saveMind(id, change_mind) : post<{ change_mind: string }>(`/api/projects/${id}/mind`, { change_mind }),
  audit: (id: string) =>
    browserMode
      ? browserStore.audit(id)
      : request<{ events: { actor: string; action: string; detail: string; created_at: string }[] }>(`/api/projects/${id}/audit`),
  disclosure: (id: string) =>
    browserMode ? browserStore.disclosure(id) : request<{ calls: LlmCall[]; replay_meta: ReplayMeta | null }>(`/api/projects/${id}/disclosure`),
  deleteProject: (id: string) => (browserMode ? browserStore.deleteProject(id) : request<void>(`/api/projects/${id}`, { method: 'DELETE' })),
};
