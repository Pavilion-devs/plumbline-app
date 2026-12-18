import {
  allowedGroqModels,
  analyzeBias,
  enforceEvidenceGuard,
  evidenceWeights,
  extractLocalClaims,
  extractWithGroq,
  isInterviewerTurn,
  parseTranscript,
  redactTranscript,
  verifyQuote,
} from '../server/analysis.mjs';
import { readJson, resolveGroqKey, sendJson } from './_util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  try {
    const input = await readJson(req);
    if (input.consent !== true) return sendJson(res, 422, { error: 'Confirm that participants consented to this analysis.' });
    const raw = String(input.text || '');
    if (!raw.trim()) return sendJson(res, 422, { error: 'Transcript text is required.' });
    const hypotheses = Array.isArray(input.hypotheses) ? input.hypotheses : [];
    if (!hypotheses.length) return sendJson(res, 409, { error: 'Seal at least one hypothesis before analyzing an interview.' });

    const model = String(input.model || 'openai/gpt-oss-20b');
    if (!allowedGroqModels.has(model)) {
      return sendJson(res, 422, { error: 'Selected model is not on Plumbline’s open-weight allowlist.' });
    }
    const useLocal = input.use_local === true;
    const plantFakeQuote = input.plant_fake_quote === true;

    const redacted = redactTranscript(raw);
    const parsed = parseTranscript(redacted.redacted);
    const turns = parsed.turns;
    const bias = analyzeBias(turns);

    const { key, source } = useLocal ? { key: '', source: '' } : resolveGroqKey(req, input);

    let proposed = [];
    let mode = 'local rules';
    let calls = [];
    let lastError = '';

    if (key) {
      let attempt = 0;
      const maxAttempts = 3;
      while (attempt < maxAttempts) {
        attempt++;
        try {
          const result = await extractWithGroq(turns, hypotheses, key, model);
          proposed = result.claims;
          calls = result.calls || [];
          mode = source === 'server' ? `Groq free tier · ${result.model}` : `Groq BYOK · ${result.model}`;
          lastError = '';
          break;
        } catch (e) {
          lastError = String(e.message || e).slice(0, 240);
          if (e.retryable && attempt < maxAttempts) {
            const delay = Math.min(8000, Math.max(1000 * attempt, e.retryAfterMs || 0));
            await new Promise((r) => setTimeout(r, delay));
            continue;
          }
          proposed = extractLocalClaims(turns, hypotheses);
          mode = 'local rules · provider fallback';
          break;
        }
      }
    } else {
      proposed = extractLocalClaims(turns, hypotheses);
    }

    if (plantFakeQuote && hypotheses.length && turns.length) {
      proposed = [
        {
          hypothesis_id: hypotheses[0].id,
          turn_idx: turns[0].idx,
          quote: 'We already signed a $50,000 annual enterprise contract for this exact product yesterday.',
          label: '[Planted fake quote for verifier demo]',
          evidence_class: 'Commitment',
          direction: 'Supports',
          _planted: true,
        },
        ...proposed,
      ];
    }

    const allowed = new Set(hypotheses.map((h) => h.id));
    const explicitInterviewers = new Set(['founder', 'interviewer', 'moderator']);
    const claims = [];
    const dropped = [];

    for (const candidate of proposed) {
      if (!allowed.has(candidate.hypothesis_id)) {
        dropped.push({
          hypothesis_id: candidate.hypothesis_id || null,
          turn_idx: candidate.turn_idx ?? null,
          quote: String(candidate.quote || '').slice(0, 300),
          reason: 'Referenced an unknown or unsealed hypothesis ID.',
        });
        continue;
      }
      const match = verifyQuote(turns, candidate.quote, candidate.turn_idx);
      if (!match) {
        dropped.push({
          hypothesis_id: candidate.hypothesis_id,
          turn_idx: candidate.turn_idx ?? null,
          quote: String(candidate.quote || '').slice(0, 300),
          reason: candidate._planted
            ? 'Planted demo hallucination — caught because the quote does not appear in the cited turn.'
            : 'Quote did not match the cited transcript turn verbatim.',
        });
        continue;
      }
      if (isInterviewerTurn(match.turn, explicitInterviewers)) {
        dropped.push({
          hypothesis_id: candidate.hypothesis_id,
          turn_idx: match.turn.idx,
          quote: match.quote.slice(0, 300),
          reason: 'Interviewer/founder turn rejected — only interviewee statements count as evidence.',
        });
        continue;
      }
      const guarded = enforceEvidenceGuard(match.quote, candidate.evidence_class);
      const direction = ['Supports', 'Contradicts', 'Neutral'].includes(candidate.direction) ? candidate.direction : 'Neutral';
      const rawLabel = String(candidate.label || 'Interview evidence').slice(0, 200);
      const label = guarded.downgraded ? `${rawLabel} (${guarded.guardNote})` : rawLabel;
      claims.push({
        hypothesis_id: candidate.hypothesis_id,
        turn_idx: match.turn.idx,
        speaker: match.turn.speaker,
        quote: match.quote,
        quote_start: match.start,
        quote_end: match.end,
        label: label.slice(0, 240),
        kind: guarded.evidenceClass,
        direction,
        weight: evidenceWeights[guarded.evidenceClass],
      });
    }

    return sendJson(res, 200, {
      redactions: redacted.count,
      malformed_lines: parsed.malformed,
      words: redacted.redacted.split(/\s+/).filter(Boolean).length,
      turns,
      bias,
      mode,
      calls,
      claims,
      dropped_quotes: dropped,
      last_error: lastError,
    });
  } catch (e) {
    return sendJson(res, e.status || 500, { error: e.message || 'Analysis failed.' });
  }
}
