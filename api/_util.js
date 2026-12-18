const hourlyRate = new Map();
let dailyCounter = { day: new Date().toISOString().slice(0, 10), count: 0 };

export const securityHeaders = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'cache-control': 'no-store',
};

export function sendJson(res, status, data, extra = {}) {
  res.writeHead(status, { ...securityHeaders, 'content-type': 'application/json; charset=utf-8', ...extra });
  res.end(JSON.stringify(data));
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_200_000) throw Object.assign(new Error('Request body exceeds the 2 MB limit.'), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400 });
  }
}

export function serverGroqKey() {
  const key = String(process.env.GROQ_API_KEY || '').trim();
  return key.length >= 20 ? key : '';
}

export function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || String(req.socket?.remoteAddress || 'unknown');
}

export function checkSharedGroqBudget(ip) {
  const limitPerHour = Number(process.env.DEMO_GROQ_LIMIT_PER_HOUR || 12);
  const dailyCap = Number(process.env.DEMO_GROQ_DAILY_CAP || 60);
  const today = new Date().toISOString().slice(0, 10);
  if (dailyCounter.day !== today) dailyCounter = { day: today, count: 0 };
  if (dailyCounter.count >= dailyCap) {
    return {
      ok: false,
      error: `The shared free-tier demo reached its daily cap (${dailyCap} calls). Paste your own free Groq key (no billing) or use local rules.`,
    };
  }
  const nowMs = Date.now();
  const entry = hourlyRate.get(ip) || { at: nowMs, count: 0 };
  if (nowMs - entry.at > 60 * 60 * 1000) {
    entry.at = nowMs;
    entry.count = 0;
  }
  if (entry.count >= limitPerHour) {
    return {
      ok: false,
      error: `Hourly demo limit reached (${limitPerHour} free-tier model calls/hour). Paste your own free Groq key or wait an hour.`,
    };
  }
  entry.count++;
  hourlyRate.set(ip, entry);
  dailyCounter.count++;
  return { ok: true };
}

export function resolveGroqKey(req, input) {
  const byok = String(req.headers['x-groq-api-key'] || '').trim();
  if (byok.length > 300) throw Object.assign(new Error('API key header is too long.'), { status: 422 });
  if (byok) {
    if (input?.free_tier_confirmed !== true) {
      throw Object.assign(new Error('Confirm that your Groq key uses a free-tier allocation with billing disabled.'), { status: 422 });
    }
    return { key: byok, source: 'byok' };
  }
  const shared = serverGroqKey();
  if (shared) {
    const budget = checkSharedGroqBudget(clientIp(req));
    if (!budget.ok) throw Object.assign(new Error(budget.error), { status: 429 });
    return { key: shared, source: 'server' };
  }
  return { key: '', source: '' };
}
