# EVD Rx — Single-User Digital Prescription Management

A clean, fast outpatient prescription management application built with React, TypeScript, Tailwind CSS, Express, and Gemini AI (`gemini-4-hydrogen`).

## Local Development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (or complete the first-run password setup screen in the browser):
   - `GEMINI_API_KEY`: Required for AI voice/note structuring and clinical safety checks.
   - `ADMIN_USERNAME`: Login username (defaults to `admin`).
   - `ADMIN_PASSWORD`: Optional server-side password override. If omitted, you will be prompted once on first launch to set your admin password.
3. Start the app on port `3000`:
   ```bash
   npm run dev
   ```

## Deploying to Vercel

1. Push this repository to GitHub (or deploy directly via Vercel CLI with `vercel`).
2. Vercel automatically detects `vercel.json`:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **API Routes**: `/api/*` routed to `/api/index.ts`
3. In Vercel **Project Settings → Environment Variables**, configure:
   - `GEMINI_API_KEY` — your Gemini API key
   - `ADMIN_USERNAME` — e.g. `admin`
   - `ADMIN_PASSWORD` — your chosen login password
   - `SESSION_SECRET` — a long random string for signing session tokens across serverless invocations
4. Deploy. Open your Vercel URL and sign in with your configured username and password.

> **Note on Vercel Serverless Storage**: When `VERCEL=1` is detected, clinic data and uploaded attachments are stored under `/tmp/evd_rx_data` in the serverless container. For permanent multi-instance persistence in production on Vercel, back `server/store.ts` with an external store or mount persistent storage via `DATA_DIR`.
