# Deployment Guide — RepoPilot AI v2.0

Because RepoPilot AI v2.0 includes a **secure Express backend** to protect API keys and handle GitHub API rate limiting, deploy it as a Node.js web service (recommended) or split the static frontend and API backend.

> **Important Security Note:** Never hardcode `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `GITHUB_TOKEN` in frontend files or `VITE_*` variables. Set them strictly as server-side environment variables.

---

## Option 1: Single-Service Node.js Hosting (Recommended)

Works on **Render**, **Railway**, **Fly.io**, or any VPS / container host.

1. Connect your Git repository.
2. Configure build & start commands:
   - **Build command:** `npm ci && npm run build`
   - **Start command:** `npm start`
   - **Node version:** `20` or higher
3. Add server-side environment variables:
   - `NODE_ENV=production`
   - `PORT=3001` (or let the platform inject `PORT`)
   - `CORS_ORIGIN=https://your-domain.example`
   - `GITHUB_TOKEN=<optional read-only token>`
   - `GROQ_API_KEY=<optional>` *(or `GEMINI_API_KEY` / `OPENAI_API_KEY`)*
4. Verify health after deploy:
   - `GET https://your-domain.example/api/health`
   - Confirm `"ok": true` and no secrets appear in the JSON payload.

---

## Option 2: Netlify (Static Frontend + External API or Serverless Proxy)

The updated [`netlify.toml`](netlify.toml) builds the Vite frontend into `dist/` and applies proper security and caching headers for hashed assets.

If hosting the frontend on Netlify while running the Express API on Render/Railway:
- Update the API base or add a Netlify proxy redirect in `netlify.toml` forwarding `/api/*` to your backend URL.
- Set `CORS_ORIGIN` on the backend to your Netlify site URL.

---

## Pre-Deploy Checklist

- [ ] `npm run typecheck` passes with 0 errors
- [ ] `npm test` passes all unit & API integration tests
- [ ] `npm run build` completes cleanly (`dist/` and `dist-server/` generated)
- [ ] `.env` is NOT committed to Git
- [ ] Production secrets set strictly in host environment variables
