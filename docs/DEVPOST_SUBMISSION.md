# Plumbline — Devpost Submission Copy

> Copy-ready responses for **AI Agents for Founders Challenge — HETIC 2026** (`ai-agents-founders-hetic-26.devpost.com`). Replace the two `[INSERT ...]` placeholders after deploying and uploading your YouTube video.

- **Project title:** Plumbline — Customer Discovery Evidence Ledger
- **Tagline (≤ 60–120 chars):** Turn customer interviews into verified evidence, challenge confirmation bias, and keep every decision with the founder.
- **Live demo URL (zero cost, no signup):** https://plumbline-app-mu.vercel.app
- **Demo video URL (≤ 3 min, YouTube/Vimeo):** `[INSERT YOUTUBE URL]`
- **Public repository:** `https://github.com/Pavilion-devs/plumbline-app`
- **Built with:** `node.js`, `typescript`, `react`, `vite`, `sqlite`, `groq`, `gpt-oss`, `vercel`, `docker`

---

## Elevator Pitch / Inspiration

Early-stage founders are told to talk to customers — then spend 4+ hours re-reading transcripts and unconsciously remembering only the quotes that confirm what they already wanted to build. A polite *"I'd totally pay for that!"* feels like validation, and without writing predictions down first, every interview gets rationalized in hindsight.

**Plumbline** is a frugal, two-pass AI agent that does the tedious synthesis work while making self-deception hard — and never decides for the founder.

## What It Does

1. **Pre-register & seal (anti-hindsight bias):** Before uploading any interview, the founder writes hypotheses, expected outcomes, and prior confidence, sealing them into an **append-only SHA-256 hash chain** (re-verified against stored rows on every load).
2. **Redact & consent:** Upload TXT, MD, VTT, or SRT transcripts (up to 2 MB). Plumbline masks emails, URLs, phone numbers (preserving ISO dates like `2026-11-20`), and full-name speaker labels (`[SPEAKER 1]`, `[SPEAKER 2]`, including WebVTT `<v Name>` tags), displays a preview, and requires consent.
3. **Pass 1 — Extractor (`openai/gpt-oss-20b`, Groq free tier):** Chunks transcripts under Groq’s 8,000 TPM free-tier limit, extracts structured candidate claims (strict JSON schema), and handles `429`/`5xx` via a durable SQLite job queue with exponential backoff retries and SSE progress.
4. **Deterministic verifier & Mom-Test guard:** Every quote must match its cited interviewee turn verbatim (with character highlight offsets). Unmatched or interviewer quotes are **dropped and shown in the Dropped Quotes drawer** (judges can toggle **“Plant a fake quote”** to watch it happen live). A deterministic rule guard downgrades hypotheticals like *"I would pay"* from `Commitment (5×)` to `Preference (1×)`.
5. **Bayesian scoring & contradictions-first review:** Fixed weights (`Commitment 5×`, `Past behavior 3×`, `Preference 1×`, `Compliment 0.25×`), capped at `5×` per interview per direction so one loud speaker can’t dominate, feed deterministic Beta-Binomial posteriors with reproducible 95% credible intervals and an *“excluding disputed”* sensitivity read.
6. **Mandatory human checkpoint:** Contradictions appear first. Both **Markdown export and PDF print** remain locked (and `@media print` hides the memo body) until the founder accepts or disputes every contradiction with a ≥ 10-character written reason (with undo and direction override).
7. **Pass 2 — Devil’s-advocate critic (`openai/gpt-oss-120b`, Groq free tier):** Receives **only** sealed hypotheses, verified quotes, and bias counts (never raw transcripts) and returns the strongest counter-case, competing explanation, fragile assumptions, a disconfirming experiment, and the next unbiased interview question.

---

## How Judges Can Test It for Free (Zero Cost, No Signup)

1. Open the live demo URL (or run `docker compose up --build` / `npm ci && npm run dev` on Node 22.13+).
2. Click **Explore a guided sample** to load 3 synthetic founder interviews — powered by a **recorded Groq live replay (`0` live calls, `$0.00`)** with real PII redaction, 1 planted hallucinated quote caught in the Dropped Quotes panel, 1 leading/pitching interviewer turn, and a `gpt-oss-120b` critic pass.
3. Try clicking **Print / save PDF** or **Export Markdown** in **Decision memo** — both are locked until you accept or dispute all 3 contradictions in **Evidence ledger** (with a ≥ 10-char note for disputes).
4. Optional live inference: create a new project, seal a hypothesis, and upload a transcript (tick **Plant a fake quote** to see the verifier drop it live). If the host has a free-tier `GROQ_API_KEY` configured, it runs free (rate-limited); otherwise paste your own free Groq key (no billing) or choose **Local deterministic rules** offline.

---

## AI Disclosure Statement *(Required)*

- **Equal Access AI compliance:** Runtime inference uses **only open-weight models on Groq’s free tier (`$0.00`, no paid credits)**, enforced in CI by `npm run check:providers` against a single endpoint (`https://api.groq.com/openai/v1/chat/completions`) and a strict 2-model allowlist:
  - **`openai/gpt-oss-20b` (Groq free tier):** Pass 1 structured evidence extraction (`strict: true` JSON schema, `reasoning_effort: low`, `max_completion_tokens: 2000`, chunked to ≤ 14,000 chars to fit Groq’s 8,000 TPM / 100 RPD free tier). *~1 call per short interview (2–3 per 30-min transcript).*
  - **`openai/gpt-oss-120b` (Groq free tier):** Pass 2 devil’s-advocate critic on verified quotes only (`max_completion_tokens: 1400`, also selectable as extractor). *1 call per critique.*
  - **`local-evidence-rules-v1` (built-in, offline):** Deterministic fallback extraction, exact quote verification, Mom-Test guard, SHA-256 chain check, Beta-Binomial scoring, and interviewer bias audit. *0 network calls, `$0.00`.*
- **Measured tokens & calls (live run on Dec 18, 2026, 3 synthetic interviews + critic):**
  - 3 × `openai/gpt-oss-20b` extractor: 2,203 input + 1,022 output tokens (3,334 ms)
  - 1 × `openai/gpt-oss-120b` critic: 921 input + 319 output tokens (1,608 ms)
  - **Total: 4 calls · 3,124 input + 1,341 output tokens (4,465 total) · 4.94 s · `$0.00`.**
  - Estimated for 5 longer 30-min interviews: ~11 calls, ~30K–38K total tokens (within free-tier limits).
  - Every live call is logged and exportable from **Settings → Download AI disclosure**.
- **AI used to build it (build-time only):** Claude assisted with drafting the initial PRD; OpenAI Codex and Antigravity (Gemini) assisted with coding, auditing, tests, and documentation under team review.

---

## Time-Saved Report *(Required)*

For one **5-interview customer-discovery round** (~25–30 min each, evaluated against 3 hypotheses):

| Step | Manual (Before) | Plumbline (After) | Notes |
| --- | ---: | ---: | --- |
| Pre-register & lock 3 hypotheses | ~10 min | ~4 min | Structured form + SHA-256 seal |
| Redact PII & format transcripts | ~25 min | ~6 min | Auto-masking + mandatory human review |
| Read, pull verbatim quotes & link | ~120 min | ~1 min AI + ~8 min spot-check | AI compute measured (~1.1 s/short call; chunked for long calls) |
| Grade strength, tally & intervals | ~35 min | < 0.1 s | Automatic Beta-Binomial + 5×/interview cap |
| Review contradictions & critic | ~20 min | ~12 min | **Deliberately kept human checkpoint** (critic ~1.6 s) |
| Audit interviewer bias | ~20 min | ~3 min | Automatic leading/pitch flags + review |
| Draft memo & next question | ~40 min | ~4 min | Export + founder “change my mind” note |
| **Total** | **~270 min (4.5 h)** | **~38 min** | **~86% estimated time saved (~3.9 h)** |

*Honest note:* Agent runtimes and token counts are **measured** (Dec 18, 2026); human reading/review minutes are transparent **engineering estimates** (a counterbalanced external stopwatch pilot is planned post-hackathon). We never subtract human review time or the interviews themselves.

---

## Human Judgment *(Required)*

- **What the agent automates:** Transcript parsing (TXT/MD/VTT/SRT), pattern-based PII masking, chunked extraction of candidate quotes/classes/directions, verbatim quote verification, Mom-Test downgrade checks, Beta-Binomial math, interviewer bias flagging, devil’s-advocate counter-arguments, and Markdown memo assembly.
- **What the human decides:** Which hypotheses and priors to seal before collecting evidence; verifying the redaction preview and confirming participant consent; accepting, disputing (with a mandatory ≥ 10-character reason), undoing, or reclassifying every claim; clearing every contradiction before unlocking export; writing what would change their mind; and deciding whether to persevere, pivot, or run more interviews.
- **Why:** Interpreting customer conversations is where founders fool themselves most easily, and contacting real people has reputational/GDPR stakes. Plumbline cannot send emails, book calls, contact interviewees, or output a “pivot / build” verdict — it keeps friction right where human judgment matters.

---

## Responsible AI *(Required)*

- **Privacy & data minimization:** Synthetic transcripts only in the bundled demo and screenshots. Consent checkbox required before upload. Distinct speaker-label redaction (`[SPEAKER 1]`, `[SPEAKER 2]`, plus WebVTT `<v Name>`), emails, URLs, and phones are masked before persistence or Groq calls. Owner-scoped `HttpOnly`/`SameSite=Lax` sessions, 30-day auto-expiry, and instant one-click project deletion.
- **Hallucination & bias safeguards:** Zero unverified quotes can enter scoring; rejected proposals are displayed transparently. Per-interview 5× capping prevents one talkative interviewee from skewing results. Mom-Test guard blocks polite hypotheticals from counting as commitments.
- **Known limitations:** Regex PII redaction can still miss inline names inside sentences — founders must inspect the preview before submitting. A verbatim quote proves a speaker *said* the words, not that the interpretation is right or the speaker told the truth. Small samples produce wide credible intervals. Not for legal, medical, or hiring decisions.
