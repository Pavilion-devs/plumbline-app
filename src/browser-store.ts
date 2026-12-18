import type {
  Claim,
  Critique,
  Direction,
  DroppedQuote,
  EvidenceClass,
  Interview,
  Job,
  LlmCall,
  ModelId,
  Project,
  ProjectCard,
  ReplayMeta,
  Score,
  Turn,
} from './api';

const STORAGE_KEY = 'plumbline_browser_state_v1';
const WEIGHTS: Record<EvidenceClass, number> = {
  Commitment: 5,
  'Past behavior': 3,
  Preference: 1,
  Compliment: 0.25,
};

type StoredHypothesis = {
  id: string;
  ordinal: number;
  statement: string;
  prediction: string;
  confidence: number;
  created_at: string;
  sealed_seq: number | null;
};

type StoredCommit = {
  seq: number;
  payload_hash: string;
  prev_hash: string;
  entry_hash: string;
  created_at: string;
};

type StoredBias = {
  leading_turns: number[];
  pitch_turns: number[];
  founder_word_ratio: number;
};

type StoredInterview = Interview & {
  idempotency_key: string;
  bias: StoredBias;
};

type StoredAudit = { actor: string; action: string; detail: string; created_at: string };

type StoredProject = {
  id: string;
  name: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
  retention_until: string;
  sealed_at: string | null;
  seal_head: string;
  seal_seq: number;
  change_mind: string;
  critique: Critique | null;
  replay_meta: ReplayMeta | null;
  hypotheses: StoredHypothesis[];
  commits: StoredCommit[];
  interviews: StoredInterview[];
  turns: Turn[];
  claims: Omit<Claim, 'interview_label' | 'hypothesis'>[];
  dropped_quotes: Omit<DroppedQuote, 'interview_label'>[];
  audit: StoredAudit[];
  llm_calls: LlmCall[];
};

type State = { projects: StoredProject[] };

const completedJobs = new Map<string, Job>();
const now = () => new Date().toISOString();
const plural = (n: number, s: string, p = `${s}s`) => `${n} ${n === 1 ? s : p}`;

function httpError(status: number, message: string, extra?: Record<string, unknown>): never {
  throw Object.assign(new Error(message), { status, ...extra });
}

function readState(): State {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { projects: [] };
    const parsed = JSON.parse(raw) as State;
    const cutoff = now();
    const active = (parsed.projects || []).filter((p) => !p.retention_until || p.retention_until >= cutoff);
    return { projects: active };
  } catch {
    return { projects: [] };
  }
}

function writeState(state: State) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function seededRandom(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let a = h || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gammaSample(shape: number, random: () => number): number {
  if (shape < 1) return gammaSample(shape + 1, random) * Math.pow(Math.max(random(), 1e-12), 1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x = 0;
    let v = 0;
    do {
      const u1 = Math.max(random(), 1e-12);
      const u2 = random();
      x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function scoreHypothesis(
  hypothesis: { id: string; confidence: number },
  claims: StoredProject['claims'],
  excludeDisputed = false,
): Score {
  const evidence = claims.filter(
    (c) => c.hypothesis_id === hypothesis.id && c.direction !== 'Neutral' && (!excludeDisputed || c.review !== 'disputed'),
  );
  const perInterview = new Map<string, number>();
  for (const c of evidence) {
    const key = `${c.interview_id}:${c.direction}`;
    perInterview.set(key, Math.min(5, (perInterview.get(key) || 0) + c.weight));
  }
  let support = 0;
  let contradict = 0;
  for (const [key, w] of perInterview) {
    if (key.endsWith(':Supports')) support += w;
    else if (key.endsWith(':Contradicts')) contradict += w;
  }
  const prior = Math.min(0.95, Math.max(0.05, Number(hypothesis.confidence) || 0));
  const alpha = prior * 2 + support;
  const beta = (1 - prior) * 2 + contradict;
  const random = seededRandom(`${hypothesis.id}:${alpha.toFixed(4)}:${beta.toFixed(4)}`);
  const samples: number[] = [];
  for (let i = 0; i < 2000; i++) {
    const x = gammaSample(alpha, random);
    const y = gammaSample(beta, random);
    samples.push(x / (x + y));
  }
  samples.sort((a, b) => a - b);
  return {
    mean: alpha / (alpha + beta),
    lower: samples[49],
    upper: samples[1949],
    evidence_count: evidence.length,
    interview_count: new Set(evidence.map((c) => c.interview_id)).size,
    insufficient: support + contradict < 3,
  };
}

async function verifyChain(p: StoredProject) {
  if (!p.seal_seq) return { verified: true, entries: 0, reason: 'No sealed entries yet.' };
  const commits = [...p.commits].sort((a, b) => a.seq - b.seq);
  if (commits.length !== p.seal_seq) {
    return { verified: false, entries: commits.length, reason: `Expected ${p.seal_seq} commit(s), found ${commits.length}.` };
  }
  let expectedPrev = '0'.repeat(64);
  for (let i = 0; i < commits.length; i++) {
    const c = commits[i];
    if (c.seq !== i + 1) return { verified: false, entries: commits.length, reason: `Sequence gap at entry ${i + 1}.` };
    if (c.prev_hash !== expectedPrev) return { verified: false, entries: commits.length, reason: `Previous hash mismatch at entry ${c.seq}.` };
    const hyps = p.hypotheses
      .filter((h) => h.sealed_seq === c.seq)
      .sort((a, b) => a.ordinal - b.ordinal)
      .map(({ id, ordinal, statement, prediction, confidence }) => ({ id, ordinal, statement, prediction, confidence }));
    const payloadHash = await sha256(JSON.stringify(hyps));
    if (payloadHash !== c.payload_hash) {
      return { verified: false, entries: commits.length, reason: `Hypothesis payload changed after sealing entry ${c.seq}.` };
    }
    const entryHash = await sha256(`${c.prev_hash}:${c.payload_hash}:${c.seq}:${c.created_at}`);
    if (entryHash !== c.entry_hash) return { verified: false, entries: commits.length, reason: `Commit digest mismatch at entry ${c.seq}.` };
    expectedPrev = c.entry_hash;
  }
  if (expectedPrev !== p.seal_head) {
    return { verified: false, entries: commits.length, reason: 'Project seal head does not match the latest commit.' };
  }
  return { verified: true, entries: commits.length, reason: 'Every sealed commit digest matches the stored hypotheses.' };
}

async function hydrate(p: StoredProject): Promise<Project> {
  const interviewMap = new Map(p.interviews.map((i) => [i.id, i]));
  const hypMap = new Map(p.hypotheses.map((h) => [h.id, h]));
  const dirRank: Record<Direction, number> = { Contradicts: 0, Supports: 1, Neutral: 2 };
  const claims: Claim[] = p.claims
    .map((c) => ({
      ...c,
      interview_label: interviewMap.get(c.interview_id)?.label || 'Interview',
      hypothesis: hypMap.get(c.hypothesis_id)?.statement || '',
    }))
    .sort((a, b) => dirRank[a.direction] - dirRank[b.direction] || b.weight - a.weight);

  const dropped_quotes: DroppedQuote[] = p.dropped_quotes.map((d) => ({
    ...d,
    interview_label: interviewMap.get(d.interview_id)?.label || 'Interview',
  }));

  const hypotheses = [...p.hypotheses]
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((h) => {
      const score = scoreHypothesis(h, p.claims, false);
      const hasDisputed = p.claims.some((c) => c.hypothesis_id === h.id && c.review === 'disputed');
      return {
        id: h.id,
        ordinal: h.ordinal,
        statement: h.statement,
        prediction: h.prediction,
        confidence: h.confidence,
        locked: h.sealed_seq !== null,
        sealed_seq: h.sealed_seq,
        score,
        score_excluding_disputed: hasDisputed ? scoreHypothesis(h, p.claims, true) : null,
      };
    });

  const leading_turns: { interview_id: string; turn_idx: number; label: string }[] = [];
  const pitch_turns: { interview_id: string; turn_idx: number; label: string }[] = [];
  let ratioSum = 0;
  let ratioCount = 0;
  for (const iv of p.interviews) {
    if (!iv.bias) continue;
    for (const idx of iv.bias.leading_turns) leading_turns.push({ interview_id: iv.id, turn_idx: idx, label: iv.label });
    for (const idx of iv.bias.pitch_turns) pitch_turns.push({ interview_id: iv.id, turn_idx: idx, label: iv.label });
    ratioSum += iv.bias.founder_word_ratio || 0;
    ratioCount++;
  }
  const founder_word_ratio = ratioCount ? Math.round(ratioSum / ratioCount) : 0;

  const target =
    [...hypotheses].sort(
      (a, b) =>
        Number(b.score.insufficient) - Number(a.score.insufficient) ||
        b.score.upper - b.score.lower - (a.score.upper - a.score.lower),
    )[0] || null;
  const fallbackQuestion = target
    ? `Walk me through the most recent time you ran into something like this: ${target.statement.replace(/[.?]+$/, '').toLocaleLowerCase()}. What was happening, what did you actually do, and what happened afterward?`
    : '';
  const next_question = target
    ? {
        hypothesis_id: target.id,
        hypothesis: target.statement,
        gap: `${plural(target.score.evidence_count, 'evidence claim')} across ${plural(target.score.interview_count, 'interview')}; posterior 95% interval ${Math.round(target.score.lower * 100)}–${Math.round(target.score.upper * 100)}%. Test: ${target.prediction}`,
        question: p.critique?.next_question || fallbackQuestion,
        source: p.critique?.next_question ? `Critic agent (${p.critique.model})` : 'Deterministic uncertainty template',
        note: 'Ask for a recent concrete example before mentioning any product.',
      }
    : null;

  const interviews: Interview[] = [...p.interviews]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(({ idempotency_key: _k, bias: _b, ...rest }) => rest);

  return {
    id: p.id,
    name: p.name,
    is_sample: p.is_sample,
    created_at: p.created_at,
    updated_at: p.updated_at,
    retention_until: p.retention_until,
    sealed: Boolean(p.sealed_at),
    seal_head: p.seal_head,
    seal_seq: p.seal_seq,
    chain_status: await verifyChain(p),
    change_mind: p.change_mind,
    critique: p.critique,
    replay_meta: p.replay_meta,
    next_question,
    hypotheses,
    interviews,
    claims,
    dropped_quotes,
    turns: p.turns,
    bias_audit: { leading_turns, pitch_turns, founder_word_ratio },
  };
}

function makeMemo(project: Project): string {
  const hypotheses = project.hypotheses
    .map((h, i) => {
      const sens = h.score_excluding_disputed
        ? ` (excluding disputed: ${Math.round(h.score_excluding_disputed.mean * 100)}%)`
        : '';
      return `### ${i + 1}. ${h.statement}\n\n**Prediction:** ${h.prediction}  \n**Prior confidence:** ${Math.round(h.confidence * 100)}%  \n**Posterior:** ${Math.round(h.score.mean * 100)}%${sens} (95% credible interval ${Math.round(h.score.lower * 100)}–${Math.round(h.score.upper * 100)}%) · ${plural(h.score.evidence_count, 'claim')} across ${plural(h.score.interview_count, 'unique interview')}\n\n${h.score.insufficient ? 'Insufficient evidence for a directional conclusion.' : 'Evidence remains exploratory; review the source claims below.'}`;
    })
    .join('\n\n');
  const claims = project.claims
    .map(
      (c) =>
        `- **${c.direction} · ${c.kind} (${c.weight}×)** — ${c.label}\n  > “${c.quote}”\n  — ${c.interview_label}, turn ${c.turn_idx}; ${c.review}${c.reason ? `: ${c.reason}` : ''}`,
    )
    .join('\n');
  const contradictions =
    project.claims
      .filter((c) => c.direction === 'Contradicts')
      .map((c) => `- ${c.review === 'disputed' ? 'Founder dispute' : 'Accepted'}: “${c.quote}”${c.reason ? ` — ${c.reason}` : ''}`)
      .join('\n') || 'No contradictions found in the analyzed interviews.';
  const dropped = project.dropped_quotes.length
    ? project.dropped_quotes.map((d) => `- “${d.quote}” — ${d.reason} (${d.interview_label})`).join('\n')
    : 'None.';
  const critique = project.critique
    ? `## Devil’s-advocate critique (${project.critique.model})\n\n*${project.critique.mode}*\n\n- **Competing explanation:** ${project.critique.competing_explanation}\n- **Strongest counter-case:** ${project.critique.strongest_countercase}\n- **Fragile assumptions:**\n${project.critique.fragile_assumptions.map((a) => `  - ${a}`).join('\n')}\n- **Disconfirming experiment:** ${project.critique.disconfirming_experiment}\n- **Next-interview question:** “${project.critique.next_question}”`
    : '## Devil’s-advocate critique\n\nNot yet run.';
  const sealLine = project.sealed
    ? `SHA-256 pre-registration chain head: \`${project.seal_head}\` (${plural(project.seal_seq, 'entry', 'entries')}, ${project.chain_status.verified ? 'verified' : 'FAILED VERIFICATION'}).`
    : 'Not sealed.';
  return `# Decision memo: ${project.name}\n\nSnapshot date: ${project.updated_at.slice(0, 10)}. ${sealLine} This memo presents evidence and uncertainty; it does not recommend a pivot or persistence.\n\n## What we set out to learn\n\n${hypotheses || 'No hypotheses recorded.'}\n\n## Evidence ledger\n\n${claims || 'No verified claims are available.'}\n\n## Rejected / dropped quote proposals (${project.dropped_quotes.length})\n\n${dropped}\n\n## Contradictions and founder review\n\n${contradictions}\n\n${critique}\n\n## Interviewer bias audit\n\nLeading-question turns: ${project.bias_audit.leading_turns.length}. Pitch turns: ${project.bias_audit.pitch_turns.length}. Founder word ratio estimate: ${project.bias_audit.founder_word_ratio}%.\n\n## What would change my mind\n\n${project.change_mind || 'No founder note recorded.'}\n\n---\n\nEvidence classes and weights are fixed rules (Commitment 5×, Past behavior 3×, Preference 1×, Compliment 0.25×), capped at 5× per interview per direction. Quotes appear only after exact transcript verification. Not for legal, medical, or hiring decisions.`;
}

async function postApi<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ error: 'The server returned an unreadable response.' }));
  if (!res.ok) httpError(res.status, data.error || `Request failed (${res.status})`);
  return data as T;
}

async function sealInternal(p: StoredProject) {
  const unsealed = p.hypotheses.filter((h) => h.sealed_seq === null).sort((a, b) => a.ordinal - b.ordinal);
  if (!unsealed.length) httpError(409, 'Add at least one new hypothesis before sealing.');
  const seq = p.seal_seq + 1;
  const stamp = now();
  const payload = unsealed.map(({ id, ordinal, statement, prediction, confidence }) => ({
    id,
    ordinal,
    statement,
    prediction,
    confidence,
  }));
  const payloadHash = await sha256(JSON.stringify(payload));
  const previous = p.seal_head || '0'.repeat(64);
  const entry = await sha256(`${previous}:${payloadHash}:${seq}:${stamp}`);
  p.commits.push({ seq, payload_hash: payloadHash, prev_hash: previous, entry_hash: entry, created_at: stamp });
  for (const h of unsealed) h.sealed_seq = seq;
  p.seal_head = entry;
  p.seal_seq = seq;
  p.sealed_at = stamp;
  p.updated_at = stamp;
  p.audit.unshift({ actor: 'guest', action: 'hypotheses_sealed', detail: `seq=${seq}; head=${entry.slice(0, 16)}…`, created_at: stamp });
  return { seq, head: entry, created_at: stamp, count: unsealed.length };
}

export const browserStore = {
  async session(): Promise<{ guest: boolean; email?: string; expires_at?: string }> {
    return { guest: true, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() };
  },
  async startSession() {
    return { guest: true, expires_at: new Date(Date.now() + 30 * 86400000).toISOString() };
  },
  async magicLink(): Promise<{ sent: boolean; message: string }> {
    httpError(
      503,
      'Email sign-in is only enabled on self-hosted Node + SMTP deployments. On this stateless Vercel deployment, your projects stay privately in your browser (localStorage).',
    );
  },
  async endSession() {
    window.localStorage.removeItem(STORAGE_KEY);
    completedJobs.clear();
  },
  async projects(): Promise<{ projects: ProjectCard[] }> {
    const state = readState();
    const cards = [...state.projects]
      .sort((a, b) => Number(b.is_sample) - Number(a.is_sample) || b.updated_at.localeCompare(a.updated_at))
      .map((p) => ({
        id: p.id,
        name: p.name,
        is_sample: p.is_sample,
        created_at: p.created_at,
        updated_at: p.updated_at,
        retention_until: p.retention_until,
        sealed: Boolean(p.sealed_at),
        interview_count: p.interviews.length,
        claim_count: p.claims.length,
      }));
    return { projects: cards };
  },
  async createProject(name: string) {
    if (!name.trim()) httpError(422, 'Project name is required.');
    const state = readState();
    const stamp = now();
    const p: StoredProject = {
      id: crypto.randomUUID(),
      name: name.trim().slice(0, 100),
      is_sample: false,
      created_at: stamp,
      updated_at: stamp,
      retention_until: new Date(Date.now() + 30 * 86400000).toISOString(),
      sealed_at: null,
      seal_head: '',
      seal_seq: 0,
      change_mind: '',
      critique: null,
      replay_meta: null,
      hypotheses: [],
      commits: [],
      interviews: [],
      turns: [],
      claims: [],
      dropped_quotes: [],
      audit: [{ actor: 'guest', action: 'project_created', detail: name.trim().slice(0, 80), created_at: stamp }],
      llm_calls: [],
    };
    state.projects.push(p);
    writeState(state);
    return { project: await hydrate(p) };
  },
  async sample() {
    const state = readState();
    const existing = state.projects.find((p) => p.is_sample);
    if (existing) return { project: await hydrate(existing) };
    const replayRes = await fetch('/sample-replay.json');
    if (!replayRes.ok) httpError(503, 'Guided sample fixture could not be loaded.');
    const replay = (await replayRes.json()) as {
      meta: ReplayMeta;
      hypotheses: { key: string; statement: string; prediction: string; confidence: number }[];
      interviews: {
        label: string;
        text: string;
        claims: { hypothesis_key: string; turn_idx: number; quote: string; label: string; evidence_class: EvidenceClass; direction: Direction }[];
        dropped_quotes: { hypothesis_key?: string; turn_idx?: number; quote: string; reason: string }[];
      }[];
      critique?: Omit<Critique, 'model' | 'mode' | 'created_at'>;
    };
    const previews = await Promise.all(
      replay.interviews.map((iv) =>
        postApi<{
          redacted_text: string;
          redactions: number;
          turns: Pick<Turn, 'idx' | 'speaker' | 'body' | 'is_question'>[];
          malformed_lines: number;
          words: number;
          bias: StoredBias;
        }>('/api/preview', { text: iv.text }),
      ),
    );
    const stamp = now();
    const p: StoredProject = {
      id: crypto.randomUUID(),
      name: 'Customer discovery · guided sample',
      is_sample: true,
      created_at: stamp,
      updated_at: stamp,
      retention_until: new Date(Date.now() + 30 * 86400000).toISOString(),
      sealed_at: null,
      seal_head: '',
      seal_seq: 0,
      change_mind: '',
      critique: replay.critique
        ? {
            model: replay.meta.critic_model,
            mode: 'recorded Groq replay · 0 live calls · $0.00',
            ...replay.critique,
            created_at: replay.meta.captured_at,
          }
        : null,
      replay_meta: replay.meta,
      hypotheses: [],
      commits: [],
      interviews: [],
      turns: [],
      claims: [],
      dropped_quotes: [],
      audit: [],
      llm_calls: [],
    };
    const keyToId = new Map<string, string>();
    replay.hypotheses.forEach((h, i) => {
      const hid = crypto.randomUUID();
      keyToId.set(h.key, hid);
      p.hypotheses.push({ id: hid, ordinal: i + 1, statement: h.statement, prediction: h.prediction, confidence: h.confidence, created_at: stamp, sealed_seq: null });
    });
    await sealInternal(p);
    replay.interviews.forEach((iv, idx) => {
      const prev = previews[idx];
      const iid = crypto.randomUUID();
      p.interviews.push({
        id: iid,
        idempotency_key: `seed:${iid}`,
        label: iv.label,
        status: 'complete',
        created_at: stamp,
        updated_at: stamp,
        word_count: prev.words,
        malformed_lines: prev.malformed_lines,
        redaction_count: prev.redactions,
        analysis_mode: `recorded Groq replay · ${replay.meta.extractor_model}`,
        rejected_quotes: (iv.dropped_quotes || []).length,
        bias: prev.bias,
      });
      for (const t of prev.turns) p.turns.push({ ...t, interview_id: iid, label: iv.label });
      for (const c of iv.claims || []) {
        const hid = keyToId.get(c.hypothesis_key);
        const turn = prev.turns.find((t) => t.idx === c.turn_idx);
        if (!hid || !turn) continue;
        const start = turn.body.indexOf(c.quote);
        if (start < 0) continue;
        p.claims.push({
          id: crypto.randomUUID(),
          interview_id: iid,
          hypothesis_id: hid,
          turn_idx: c.turn_idx,
          speaker: turn.speaker,
          quote: c.quote,
          quote_start: start,
          quote_end: start + c.quote.length,
          label: c.label,
          kind: c.evidence_class,
          direction: c.direction,
          weight: WEIGHTS[c.evidence_class] ?? 1,
          review: 'pending',
          reason: null,
        });
      }
      for (const d of iv.dropped_quotes || []) {
        p.dropped_quotes.push({
          id: crypto.randomUUID(),
          interview_id: iid,
          hypothesis_id: d.hypothesis_key ? keyToId.get(d.hypothesis_key) || null : null,
          turn_idx: d.turn_idx ?? null,
          quote: d.quote,
          reason: d.reason,
          created_at: stamp,
        });
      }
    });
    p.audit.unshift({
      actor: 'guest',
      action: 'sample_project_created',
      detail: `Illustrative synthetic sample (recorded Groq replay from ${replay.meta.captured_at.slice(0, 10)}; 0 live calls).`,
      created_at: stamp,
    });
    state.projects.push(p);
    writeState(state);
    return { project: await hydrate(p) };
  },
  async project(id: string) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    return { project: await hydrate(p) };
  },
  async addHypotheses(id: string, rows: { statement: string; prediction: string; confidence: number }[]) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    let ord = p.hypotheses.reduce((m, h) => Math.max(m, h.ordinal), 0) + 1;
    const stamp = now();
    for (const h of rows) {
      p.hypotheses.push({ id: crypto.randomUUID(), ordinal: ord++, statement: h.statement.trim(), prediction: h.prediction.trim(), confidence: h.confidence, created_at: stamp, sealed_seq: null });
    }
    p.updated_at = stamp;
    p.audit.unshift({ actor: 'guest', action: 'hypothesis_added', detail: `count=${rows.length}`, created_at: stamp });
    writeState(state);
    return { project: await hydrate(p) };
  },
  async seal(id: string) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    const seal = await sealInternal(p);
    writeState(state);
    return { seal, project: await hydrate(p) };
  },
  async preview(text: string) {
    return postApi<{
      redacted_text: string;
      redactions: number;
      turns: Pick<Turn, 'idx' | 'speaker' | 'body' | 'is_question'>[];
      malformed_lines: number;
      words: number;
    }>('/api/preview', { text });
  },
  async addInterview(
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
  ) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    if (!p.sealed_at) httpError(409, 'Seal at least one hypothesis before uploading interview evidence.');
    if (p.hypotheses.some((h) => h.sealed_seq === null)) httpError(409, 'Seal the latest hypotheses before uploading interview evidence.');
    const dup = p.interviews.find((i) => i.idempotency_key === payload.idempotencyKey);
    if (dup) {
      const jid = `local-${dup.id}`;
      completedJobs.set(jid, { id: jid, status: 'complete', stage: 'complete', attempts: 1, last_error: null, interview_status: 'complete' });
      return { interview: dup, job_id: jid };
    }
    const headers: Record<string, string> = {};
    if (payload.key) headers['x-groq-api-key'] = payload.key;
    const res = await postApi<{
      redactions: number;
      malformed_lines: number;
      words: number;
      turns: Pick<Turn, 'idx' | 'speaker' | 'body' | 'is_question'>[];
      bias: StoredBias;
      mode: string;
      calls: { model: string; tokens_in: number; tokens_out: number; latency_ms: number }[];
      claims: { hypothesis_id: string; turn_idx: number; speaker: string; quote: string; quote_start: number; quote_end: number; label: string; kind: EvidenceClass; direction: Direction; weight: number }[];
      dropped_quotes: { hypothesis_id: string | null; turn_idx: number | null; quote: string; reason: string }[];
      last_error: string;
    }>(
      '/api/extract',
      {
        text: payload.text,
        consent: true,
        model: payload.model,
        use_local: payload.useLocal,
        plant_fake_quote: payload.plantFakeQuote,
        free_tier_confirmed: payload.freeTierConfirmed,
        hypotheses: p.hypotheses.map(({ id: hid, statement, prediction }) => ({ id: hid, statement, prediction })),
      },
      headers,
    );
    const stamp = now();
    const iid = crypto.randomUUID();
    const interview: StoredInterview = {
      id: iid,
      idempotency_key: payload.idempotencyKey,
      label: payload.label,
      status: 'complete',
      created_at: stamp,
      updated_at: stamp,
      word_count: res.words,
      malformed_lines: res.malformed_lines,
      redaction_count: res.redactions,
      analysis_mode: res.mode,
      rejected_quotes: res.dropped_quotes.length,
      bias: res.bias,
    };
    p.interviews.push(interview);
    for (const t of res.turns) p.turns.push({ ...t, interview_id: iid, label: payload.label });
    for (const c of res.claims) {
      p.claims.push({ id: crypto.randomUUID(), interview_id: iid, ...c, review: 'pending', reason: null });
    }
    for (const d of res.dropped_quotes) {
      p.dropped_quotes.push({ id: crypto.randomUUID(), interview_id: iid, ...d, created_at: stamp });
    }
    for (const c of res.calls || []) {
      p.llm_calls.push({ provider: 'Groq', model: c.model, role: 'extractor', tokens_in: c.tokens_in, tokens_out: c.tokens_out, latency_ms: c.latency_ms, created_at: stamp });
    }
    p.updated_at = stamp;
    p.audit.unshift({
      actor: 'worker',
      action: 'interview_analyzed',
      detail: `interview=${payload.label}; mode=${res.mode}; claims=${res.claims.length}; dropped=${res.dropped_quotes.length}`,
      created_at: stamp,
    });
    writeState(state);
    const jid = `local-${crypto.randomUUID()}`;
    completedJobs.set(jid, { id: jid, status: 'complete', stage: 'complete', attempts: 1, last_error: res.last_error || null, interview_status: 'complete' });
    return { interview, job_id: jid };
  },
  async runCritique(id: string, key: string, freeTierConfirmed: boolean) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    const detail = await hydrate(p);
    if (!detail.claims.length) httpError(409, 'Add and analyze at least one interview before running the critic agent.');
    const headers: Record<string, string> = {};
    if (key) headers['x-groq-api-key'] = key;
    const res = await postApi<{ critique: Critique; call: LlmCall }>(
      '/api/critique',
      { hypotheses: detail.hypotheses, claims: detail.claims, bias_audit: detail.bias_audit, free_tier_confirmed: freeTierConfirmed },
      headers,
    );
    p.critique = res.critique;
    p.llm_calls.push(res.call);
    p.updated_at = now();
    p.audit.unshift({
      actor: 'worker',
      action: 'critic_completed',
      detail: `model=${res.call.model}; tokens=${res.call.tokens_in + res.call.tokens_out}; latency=${res.call.latency_ms}ms`,
      created_at: p.updated_at,
    });
    writeState(state);
    return { project: await hydrate(p) };
  },
  async job(id: string): Promise<Job> {
    return completedJobs.get(id) || { id, status: 'complete', stage: 'complete', attempts: 1, last_error: null, interview_status: 'complete' };
  },
  async review(claimId: string, status: 'pending' | 'accepted' | 'disputed', reason = '', direction?: Direction) {
    const state = readState();
    for (const p of state.projects) {
      const c = p.claims.find((x) => x.id === claimId);
      if (!c) continue;
      const trimmed = reason.trim().slice(0, 2000);
      if (status === 'disputed' && trimmed.length < 10) httpError(422, 'A dispute reason must contain at least 10 characters.');
      c.review = status;
      c.reason = status === 'disputed' ? trimmed : null;
      if (direction) c.direction = direction;
      p.updated_at = now();
      p.audit.unshift({ actor: 'guest', action: 'claim_reviewed', detail: `claim=${claimId.slice(0, 8)}; status=${status}; direction=${c.direction}`, created_at: p.updated_at });
      writeState(state);
      return { ok: true };
    }
    httpError(404, 'Evidence claim not found.');
  },
  async memo(id: string) {
    const { project } = await this.project(id);
    const pending = project.claims.filter((c) => c.direction === 'Contradicts' && c.review === 'pending');
    if (pending.length) httpError(409, 'Review or dispute every contradiction before exporting.', { pending: pending.length });
    return { markdown: makeMemo(project) };
  },
  async saveMind(id: string, change_mind: string) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    const value = change_mind.trim().slice(0, 2000);
    p.change_mind = value;
    p.updated_at = now();
    p.audit.unshift({ actor: 'guest', action: 'change_mind_updated', detail: `characters=${value.length}`, created_at: p.updated_at });
    writeState(state);
    return { change_mind: value };
  },
  async audit(id: string) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    return { events: p.audit };
  },
  async disclosure(id: string) {
    const state = readState();
    const p = state.projects.find((x) => x.id === id);
    if (!p) httpError(404, 'Project not found.');
    return { calls: p.llm_calls, replay_meta: p.replay_meta };
  },
  async deleteProject(id: string) {
    const state = readState();
    state.projects = state.projects.filter((x) => x.id !== id);
    writeState(state);
  },
};
