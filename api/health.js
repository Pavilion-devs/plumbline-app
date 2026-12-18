import { allowedGroqModels } from '../server/analysis.mjs';
import { sendJson, serverGroqKey } from './_util.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed.' });
  return sendJson(res, 200, {
    ok: true,
    storage: 'vercel-browser',
    models: [...allowedGroqModels],
    server_groq_configured: Boolean(serverGroqKey()),
    replay_available: true,
  });
}
