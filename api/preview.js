import { analyzeBias, parseTranscript, redactTranscript } from '../server/analysis.mjs';
import { readJson, sendJson } from './_util.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
  try {
    const input = await readJson(req);
    const result = redactTranscript(String(input.text || ''));
    const parsed = parseTranscript(result.redacted);
    const bias = analyzeBias(parsed.turns);
    return sendJson(res, 200, {
      redacted_text: result.redacted,
      redactions: result.count,
      turns: parsed.turns,
      malformed_lines: parsed.malformed,
      words: result.redacted.split(/\s+/).filter(Boolean).length,
      bias,
    });
  } catch (e) {
    return sendJson(res, e.status || 422, { error: e.message || 'Unable to parse transcript.' });
  }
}
