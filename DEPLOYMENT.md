# Deployment Guide

Order matters: GitHub, then Render (backend), then Vercel (frontend), then CORS.

## 1. Run locally (Node 22)
    cd backend && npm ci && cp .env.example .env    # put GEMINI_API_KEY in .env
    npm test && npm start
    # second terminal
    cd frontend && npm ci && npm run dev
Open http://localhost:5173. Windows cmd: use `copy` instead of `cp`.

## 2. Push to GitHub
    git status          # .env must NOT be listed
    git add .
    git commit -m "Security hardening, tests and deployment docs"
    git push

## 3. Backend on Render
New > Web Service > choose the repo.

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Instance Type | Free |
| Health Check Path | `/api/health` |

Environment variables: `GEMINI_API_KEY` (secret), `TRUST_PROXY=1`, `NODE_VERSION=22`,
`FRONTEND_ORIGIN=http://localhost:5173` (changed in step 5). Do not set `PORT`.
Check: `https://YOUR-BACKEND.onrender.com/api/health` shows `"keyConfigured": true`.

## 4. Frontend on Vercel
Add New > Project > import the repo.
Root Directory `frontend`, Framework `Vite`, variable `VITE_API_URL=https://YOUR-BACKEND.onrender.com`. Deploy.

## 5. Connect them (CORS)
On Render set `FRONTEND_ORIGIN=https://YOUR-APP.vercel.app` (comma-separate extra origins), save and redeploy.

## 6. Verify
    cd backend && node samples.mjs https://YOUR-BACKEND.onrender.com
Then open the Vercel site and try all samples, your own text, and both Copy buttons.

## Troubleshooting
| Problem | Fix |
|---|---|
| "Cannot reach the server" | Free Render sleeps after 15 idle minutes; wait about a minute. Check `VITE_API_URL`. |
| Site still calls localhost | Set `VITE_API_URL` on Vercel, then **redeploy**. |
| `ORIGIN_NOT_ALLOWED` / CORS error | `FRONTEND_ORIGIN` must match the site address. Vercel preview URLs differ from the main URL. |
| `MISSING_API_KEY` | Add `GEMINI_API_KEY` on Render and redeploy. |
| `INVALID_API_KEY` | Create a new key in Google AI Studio. |
| `RATE_LIMITED` | Wait a minute. It is either our limit or Gemini's quota (see Render logs). |
| Different users limited together | Try `TRUST_PROXY=2` or `3`; do not set it higher than needed. |
| `AI_ERROR` | See Render logs; check the model names. |
| Build fails | Check Root Directory and Node version. |

## If a key is ever leaked
Delete it in Google AI Studio first, create a new one, update Render. Removing it in a new commit is not enough.
