<div align="center">

# Plumbline

### Customer Discovery Evidence Ledger — Validate. Verify. Decide.

A frugal, two-pass AI agent for the **AI Agents for Founders Challenge (HETIC 2026)** that turns customer interviews into transcript-verified evidence, surfaces contradictions first, runs a devil’s-advocate critic, and keeps every decision with the founder.

[![CI workflow](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/Node.js-22.13%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-9A7025.svg)](LICENSE)
[![Runtime Cost](https://img.shields.io/badge/Runtime_Cost-%240.00_Free_Tier-2E7D32)](docs/ai-disclosure.md)
[![Models](https://img.shields.io/badge/Models-gpt--oss--20b%20%2F%20120b-3178C6)](docs/ai-disclosure.md)

<br/>

> **Quick links for judges**  
> • **Live Demo (Vercel, zero signup, zero key):** **https://plumbline-app-mu.vercel.app**  
> • **Demo Video (≤ 3 min):** *Add your YouTube/Vimeo link here after recording (script in [docs/demo-script.md](docs/demo-script.md))*  
> • **Copy-ready Devpost submission:** [docs/DEVPOST_SUBMISSION.md](docs/DEVPOST_SUBMISSION.md)  
> • **30-second judge path:** Click **Explore a guided sample** to load a **recorded Groq live replay (`0` live calls, `$0.00`)** — 3 synthetic interviews, 7/7 verified quotes, 1 caught fabricated quote, 2 PII redactions, 1 leading-question bias flag, a verified SHA-256 chain, and a `gpt-oss-120b` devil’s-advocate critique.

<br/>
<img src="docs/images/landing.png" alt="Plumbline landing page with customer discovery evidence workspace preview" width="920" />
</div>

## Table of contents

- [Why Plumbline](#why-plumbline)
- [How it works (Two-pass agent)](#how-it-works-two-pass-agent)
- [Product tour](#product-tour)
- [Quick start & Docker](#quick-start--docker)
- [Deploy free (Vercel or Render)](#deploy-free-vercel-or-render)
- [Equal Access AI & measured tokens](#equal-access-ai--measured-tokens)
- [Architecture](#architecture)
- [API overview](#api-overview)
- [Verification & evaluation](#verification--evaluation)
- [Hackathon documents & submission checklist](#hackathon-documents--submission-checklist)
- [Known limitations](#known-limitations)
- [License](#license)

## Why Plumbline

Founders interview customers and then unconsciously remember quotes that confirm what they already wanted to build. Polite compliments (*“I’d totally pay for that!”*) feel like validation, and unrecorded predictions drift in hindsight.

Plumbline **never** emails participants, books calls, or recommends whether to pivot or build. It automates the slow evidence extraction and verification, then puts deliberate friction right where human judgment matters: pre-registered SHA-256 predictions, contradictions ranked first, a devil’s-advocate critic, and a hard lock on both Markdown and PDF export until every contradiction is addressed.

## How it works (Two-pass agent)

| Step | Who | What happens |
| --- | --- | --- |
| 1. **Pre-register & seal** | Founder | Record hypotheses, expected outcomes, and prior confidence; seal into an append-only **SHA-256 hash chain** (recomputed and verified against stored rows on every load). |
| 2. **Redact & consent** | Code + Founder | Upload TXT, MD, VTT, or SRT (≤ 2 MB). Emails, URLs, phones (preserving ISO dates like `2026-11-20`), and full-name speaker labels (`[SPEAKER 1]`, `[SPEAKER 2]`, incl. WebVTT `<v Name>`) are masked. Preview redactions and confirm consent. |
| 3. **Pass 1 — Extract** | Groq `openai/gpt-oss-20b` *(or local rules)* | Transcripts are chunked to ≤ 14,000 chars for Groq’s **8,000 TPM** free limit and parsed into strict JSON proposals inside a durable SQLite WAL job queue (exponential backoff retries on `429`/`5xx`, SSE progress). |
| 4. **Verify & guard** | Deterministic code | Every quote must match its cited **interviewee** turn verbatim (with character offsets). Unmatched quotes go to the **Dropped Quotes inspector** (toggle **Plant a fake quote** to watch it live). A Mom-Test guard downgrades hypothetical `"I would pay"` phrasing from `Commitment (5×)` to `Preference (1×)`. |
| 5. **Score uncertainty** | Deterministic code | Fixed weights (`Commitment 5×`, `Past behavior 3×`, `Preference 1×`, `Compliment 0.25×`), **capped at `5×` per interview per direction**, feed reproducible 2,000-sample Beta-Binomial 95% credible intervals plus an *“excluding disputed”* sensitivity read. |
| 6. **Human checkpoint** | Founder | Contradictions appear first. Accept, dispute (requires ≥ 10-char written reason), undo, or override direction. **Both Markdown export and PDF print stay locked** (and `@media print` hides the memo body) until zero contradictions remain pending. |
| 7. **Pass 2 — Critic** | Groq `openai/gpt-oss-120b` | Receives **only** sealed hypotheses, verified quotes, and interviewer bias counts (never raw transcripts). Returns the strongest counter-case, competing explanation, fragile assumptions, a disconfirming experiment, and the next unbiased question. |

## Product tour

All screenshots show the bundled **synthetic** guided sample (recorded Groq live replay, `0` live calls, `$0.00`).

| Overview | Hypothesis register (SHA-256) |
| :---: | :---: |
| ![Overview](docs/images/overview.png) | ![Hypotheses](docs/images/hypotheses.png) |

| Interviews (PII redacted) | Settings & AI disclosure |
| :---: | :---: |
| ![Interviews](docs/images/interviews.png) | ![Settings](docs/images/settings.png) |

### Evidence ledger (contradictions first + dropped fake quote)
<p align="center"><img src="docs/images/evidence-ledger.png" alt="Evidence ledger showing dropped quote proposal and 7 verified claims with contradictions first" width="920" /></p>

### Decision memo (locked export + `gpt-oss-120b` devil’s-advocate critic)
<p align="center"><img src="docs/images/decision-memo.png" alt="Decision memo showing locked Markdown/PDF export, credible intervals, and devil's-advocate critic" width="920" /></p>

## Quick start & Docker

### Local (Node.js 22.13+)

```sh
git clone https://github.com/Pavilion-devs/plumbline-app.git
cd plumbline-app
npm ci
cp .env.example .env   # optional: add a free-tier GROQ_API_KEY (billing disabled)
npm run dev            # API on :8787, Vite on :5173
```

Open `http://localhost:5173` and click **Explore a guided sample** (works with no signup and no API key).

### Verify locally

```sh
npm run verify
```

Runs `npm run check:providers` (scans all `server/*.mjs` for the single Groq endpoint and allowlist), `npm test` (16 deterministic unit + API integration tests), and `npm run build` (`tsc --noEmit && vite build`).

### Docker Compose

```sh
docker compose up --build
```

Runs a single non-root (`USER node`) container on `http://localhost:8787` with SQLite WAL persisted to a Docker volume.

## Deploy free (Vercel or Render)

### Option A — Vercel Hobby (`$0`, recommended, 1-click)

Plumbline ships stateless Vercel Node.js 22 serverless functions in `api/` (`health.js`, `preview.js`, `extract.js`, `critique.js`) plus [vercel.json](vercel.json). When deployed on Vercel, `GET /api/health` returns `"storage": "vercel-browser"` and the UI automatically stores projects privately in each user’s browser (`localStorage`, with Web Crypto SHA-256 chain verification) — no database, no cold-start session loss, and zero disk writes.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Pavilion-devs/plumbline-app&env=GROQ_API_KEY&envDescription=Optional%20free-tier%20Groq%20key%20(billing%20disabled).%20Leave%20empty%20for%20recorded%20replay%20%2B%20BYOK%20only.&project-name=plumbline-app&framework=vite)

Or manually in Vercel:
1. **Add New → Project** → import `Pavilion-devs/plumbline-app` (Vite framework, build command `npm run build`, output `dist` are auto-detected from [vercel.json](vercel.json)).
2. Under **Environment Variables**, optionally add `GROQ_API_KEY` (a free-tier Groq key with billing disabled) so judges can run live inference at `$0.00` without bringing a key (`DEMO_GROQ_LIMIT_PER_HOUR=12`, `DEMO_GROQ_DAILY_CAP=60`).
3. Click **Deploy** and check `GET /api/health` (`"storage": "vercel-browser"`, `"server_groq_configured": true`).

### Option B — Render (Docker + SQLite)

1. Push this repo to GitHub and choose **New → Blueprint** in Render ([render.yaml](render.yaml)).
2. Optionally add `GROQ_API_KEY` (free tier, billing disabled) and `APP_ORIGIN`, then confirm `GET /api/health`.

## Equal Access AI & measured tokens

Plumbline uses **only open-weight models on Groq’s free tier (`$0.00`)** — `openai/gpt-oss-20b` (Pass 1 extractor) and `openai/gpt-oss-120b` (Pass 2 critic, also selectable as extractor) — plus offline deterministic local rules. Users pasting their own Groq key must explicitly tick a **free-tier / billing-disabled** confirmation checkbox; keys live strictly in browser and transient queued-job memory.

**Measured live run (December 18, 2026, 3 synthetic interviews + critic):**
- **4 calls** (3 × `gpt-oss-20b` extractor + 1 × `gpt-oss-120b` critic)
- **3,124 input tokens · 1,341 output tokens (4,465 total) · 4.94 s · `$0.00`**
- **7 / 7 quotes verified verbatim · 1 / 1 planted fake quote dropped**

See full per-call breakdown and build-time AI disclosure in [docs/ai-disclosure.md](docs/ai-disclosure.md).

## Architecture

<p align="center"><img src="docs/images/architecture.svg" alt="Plumbline two-pass architecture diagram" width="920" /></p>

See [docs/architecture.md](docs/architecture.md) for the pipeline, Mermaid diagrams, trust boundaries, and single-instance deployment notes.

## API overview

Same-origin JSON API protected by `HttpOnly`, `SameSite=Lax` session cookies (`Secure` on HTTPS) and security headers (`CSP`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`). Foreign project IDs return `404`.

| Method & path | Purpose |
| --- | --- |
| `GET /api/health` | Readiness, SQLite mode, allowlisted models, `server_groq_configured`, `replay_available`. |
| `GET / POST / DELETE /api/session` | Inspect, create, or revoke a session cookie. |
| `POST /api/auth/magic-link`, `GET /api/auth/verify` | Optional single-use 15-min SMTP email sign-in (same-session guest migration only). |
| `GET / POST /api/projects`, `POST /api/projects/sample` | List/create owner-scoped projects or seed the recorded-replay guided sample. |
| `GET / DELETE /api/projects/:id` | Read project detail (with recomputed `chain_status`, `dropped_quotes`, `critique`) or delete permanently. |
| `POST /api/projects/:id/hypotheses`, `POST /api/projects/:id/seal` | Append predictions and seal into the SHA-256 hash chain. |
| `GET /api/projects/:id/verify-chain` | Recompute and verify every `hypothesis_commits` digest against stored hypotheses. |
| `POST /api/transcripts/preview`, `POST /api/projects/:id/interviews` | Preview redactions or queue an idempotent analysis job (supports `model`, `use_local`, `plant_fake_quote`, `free_tier_confirmed`). |
| `POST /api/projects/:id/critique` | Run Pass 2 devil’s-advocate critic (`openai/gpt-oss-120b`) on verified quotes only. |
| `GET /api/jobs/:id`, `GET /api/jobs/:id/events` | Poll or stream SSE job progress. |
| `POST /api/claims/:id/review` | Accept, dispute (≥ 10-char reason), undo (`pending`), or override direction. |
| `GET /api/projects/:id/memo`, `POST /api/projects/:id/mind` | Export gate-checked deterministic Markdown memo or save the founder’s “change my mind” note. |
| `GET /api/projects/:id/audit`, `GET /api/projects/:id/disclosure` | Inspect audit events and recorded live model calls/tokens/latencies. |

## Verification & evaluation

- `npm run verify`: **16 / 16 tests passing**, provider policy check passing, TypeScript + Vite build passing, `0` production vulnerabilities in `npm audit --omit=dev`.
- Live end-to-end smoke check (Dec 18, 2026): confirmed live `gpt-oss-20b` extraction (594 in / 223 out tokens, 1,955 ms), planted fake-quote drop (`1/1`), crash checks (`GET /%` → `400`, `GET /assets` → `200`), and locked PDF print button while contradictions are pending.
- **Estimated time saved:** ~270 min (4.5 h) manual → ~38 min with Plumbline per 5-interview round (**~86% saved**, including retained human review time). Full breakdown in [docs/evaluation.md](docs/evaluation.md).

## Hackathon documents & submission checklist

- [Copy-ready Devpost submission](docs/DEVPOST_SUBMISSION.md)
- [AI Disclosure Statement](docs/ai-disclosure.md)
- [Evaluation & Time-Saved Report](docs/evaluation.md)
- [Challenge Rubric Map](docs/rubric-map.md)
- [Architecture & Trust Boundaries](docs/architecture.md)
- [Demo Recording Script (≤ 3 min)](docs/demo-script.md)
- [Deployment Guide](docs/deployment.md)
- [Privacy Notice](PRIVACY.md) · [Security Policy](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

- [x] Public repository with MIT [LICENSE](LICENSE), CI, CodeQL, and Gitleaks.
- [x] Recorded live Groq guided sample (`0` live calls, `$0.00`), verified quotes, dropped fake quote, redactions, and bias flags.
- [x] Both `openai/gpt-oss-20b` (extractor) and `openai/gpt-oss-120b` (critic) wired, verified live, and enforced by CI allowlist.
- [x] Measured per-call tokens/latencies, AI Disclosure, Time-Saved Report, Human Judgment, and Responsible AI sections.
- [x] Real SHA-256 chain verification + locked Markdown and PDF export gates.
- [x] Deployed live on Vercel: https://plumbline-app-mu.vercel.app (`GET /api/health` verified: `"storage": "vercel-browser"`, `"server_groq_configured": true`, `"replay_available": true`).
- [ ] Record & upload ≤ 3-minute captioned demo video to YouTube/Vimeo and paste link above.
- [ ] Confirm all 2–4 student teammates are added on Devpost and submit before **December 18, 2026, 17:00 CET**.

## Known limitations

- Single Node.js process with SQLite WAL (not horizontally scalable; Render free tier disk resets across deploys/restarts).
- Pattern-based PII redaction can still miss inline names inside sentences — always inspect the preview and edit the transcript above before submitting.
- No second remote LLM provider fallback (e.g., Gemini/OpenRouter) or local Ollama adapter yet.
- The 7/7 synthetic-sample audit and ~86% time-saved figure combine measured live agent compute with small-sample synthetic checks and engineering estimates for human reading/review; an independent external pilot is still planned.

## License

Released under the [MIT License](LICENSE). Built with React, TypeScript, Vite, Node.js, SQLite, Lucide, and optional Nodemailer SMTP.
