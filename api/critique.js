import { critiqueWithGroq } from '../server/analysis.mjs';
import { readJson, resolveGroqKey, sendJson } from './_util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  try {
    const input = await readJson(req);
    const { key, source } = resolveGroqKey(req, input);
    if (!key) {
      return sendJson(res, 503, { error: 'The devil’s-advocate critic requires a free-tier Groq key (in Settings or Vercel env GROQ_API_KEY).' });
    }
    const hypotheses = Array.isArray(input.hypotheses) ? input.hypotheses : [];
    const claims = Array.isArray(input.claims) ? input.claims : [];
    const biasAudit = input.bias_audit || { leading_turns: [], pitch_turns: [], founder_word_ratio: 0 };
    if (!claims.length) {
      return sendJson(res, 409, { error: 'Add and analyze at least one interview before running the critic agent.' });
    }
    const model = 'openai/gpt-oss-120b';
    const result = await critiqueWithGroq(hypotheses, claims, biasAudit, key, model);
    return sendJson(res, 200, {
      critique: {
        model,
        mode: `Groq ${source === 'server' ? 'free tier' : 'BYOK'} · ${model} · $0.00`,
        ...result.critique,
        created_at: new Date().toISOString(),
      },
      call: {
        provider: 'Groq',
        model,
        role: 'critic',
        tokens_in: result.usage?.prompt_tokens || 0,
        tokens_out: result.usage?.completion_tokens || 0,
        latency_ms: result.latency_ms || 0,
        created_at: new Date().toISOString(),
      },
    });
  } catch (e) {
    return sendJson(res, e.status || 500, { error: e.message || 'Critic pass failed.' });
  }
}
