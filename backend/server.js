import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createAnalyzer } from './analyze.js';

const PORT = process.env.PORT || 3001;
const MAX_CHARS = 5000;
const apiKey = process.env.GEMINI_API_KEY?.trim();
const models = [process.env.GEMINI_MODEL || 'gemini-3.8-flash', process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite'];
const origins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim().replace(/\/+$/, ''));
const PER_IP = Number(process.env.RATE_LIMIT_PER_MIN) || 10;
const TOTAL = Number(process.env.RATE_LIMIT_TOTAL_PER_MIN) || 30;
const analyze = apiKey ? createAnalyzer({ apiKey, models, baseUrl: process.env.GEMINI_BASE_URL }) : null;

const app = express();
const fail = (res, status, code, message) => res.status(status).json({ error: { code, message } });

// Number of proxies in front of the server (needed to see the real visitor IP when hosted).
app.set('trust proxy', Number(process.env.TRUST_PROXY) || 0);
app.use(helmet());
// Block other websites. Tools without an Origin header (curl, health checks) pass; rate limits cover them.
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && !origins.includes(origin)) return fail(res, 403, 'ORIGIN_NOT_ALLOWED', 'This website may not use the API.');
  next();
});
app.use(cors({ origin: origins, methods: ['GET', 'POST'] }));

const limiter = (limit, extra) => rateLimit({
  windowMs: 60_000,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => fail(res, 429, 'RATE_LIMITED', 'Too many requests. Wait a minute and try again.'),
  ...extra,
});
// Per visitor first, then a cap for everyone together to protect the Gemini quota.
app.post('/api/analyze', limiter(PER_IP), limiter(TOTAL, { keyGenerator: () => 'all' }));
app.use(express.json({ limit: '50kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true, keyConfigured: Boolean(apiKey), model: models[0] }));

app.post('/api/analyze', async (req, res) => {
  const raw = req.body?.text;
  if (typeof raw !== 'string') return fail(res, 400, 'INVALID_INPUT', 'Send JSON like {"text": "client request"}.');
  // Remove invisible control characters (tabs and new lines are kept).
  const text = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  if (!text.trim()) return fail(res, 400, 'EMPTY_INPUT', 'Please enter a client request.');
  if (text.length > MAX_CHARS) return fail(res, 413, 'INPUT_TOO_LONG', `Keep the request under ${MAX_CHARS} characters.`);
  if (!analyze) return fail(res, 503, 'MISSING_API_KEY', 'The server has no Gemini API key. Add it to .env and restart.');

  try {
    res.json(await analyze(text));
  } catch (error) {
    const status = error.status;
    // Log details on the server only; the browser gets a safe message.
    console.error('Gemini error:', status ?? error.name, String(error.message).replaceAll(apiKey, '[key]'));
    if (status === 401 || status === 403 || /api[ _]key/i.test(error.message))
      return fail(res, 502, 'INVALID_API_KEY', 'Gemini rejected the API key. Check it in .env and restart.');
    if (status === 429) return fail(res, 429, 'RATE_LIMITED', 'Gemini usage limit reached. Wait a minute and try again.');
    return fail(res, 502, 'AI_ERROR', 'The AI could not analyze this request. Please try again.');
  }
});

app.use((req, res) => fail(res, 404, 'NOT_FOUND', 'Unknown endpoint.'));
app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') return fail(res, 400, 'INVALID_JSON', 'The request body is not valid JSON.');
  if (error.type === 'entity.too.large') return fail(res, 413, 'INPUT_TOO_LONG', 'The request is too large.');
  if (error.status >= 400 && error.status < 500) return fail(res, error.status, 'INVALID_INPUT', 'The request could not be read.');
  console.error(error.message);
  fail(res, 500, 'SERVER_ERROR', 'Something went wrong on the server.');
});

app.listen(PORT, () => console.log(`BriefReady API on http://localhost:${PORT} (key ${apiKey ? 'loaded' : 'MISSING'})`));
