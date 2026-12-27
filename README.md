# DisasterLens

AI-assisted disaster image assessment. Upload a disaster photo, enter where it was taken, and **Google Gemini** describes the visible evidence, estimates severity, and suggests response actions. Save incidents to Supabase and review them on a dashboard with Google Maps.

> Built for the PromptWars x TechSpark hackathon (problem: *Agentic AI-Powered Disaster Assessment & Response System*). This is a **basic prototype**. See "Not implemented" below.

## Live Demo & Screenshots

- **Live Demo**: `https://your-app.vercel.app` *(replace with your deployed URL)*
- **Screenshots**:
  - `![Dashboard overview](docs/screenshot-dashboard.png)` *(add your screenshot)*
  - `![AI assessment result](docs/screenshot-assessment.png)` *(add your screenshot)*

## What is actually implemented

1. Dashboard with preloaded **sample/demo** incidents (flagged `SAMPLE`) and live stats.
2. Image upload (JPG/PNG/WebP, max 8 MB, resized in the browser before sending).
3. **Operator-entered** latitude/longitude (validated). Coordinates are typed by the user, never derived by AI.
4. `/api/ai` (Vercel serverless) sends the image and optional note to Gemini and returns a fixed JSON schema: disaster type, summary, severity, confidence, visible people/buildings/vehicles (conservative estimates), visible damage, access issues, recommendations with reasons, limitations.
5. Transparent **rule-based priority score** (severity + visible people + affected buildings + access problems). The reasons are shown to the user. This is not a multi-agent system.
6. Save to Supabase, then dashboard refresh.
7. **Gemini briefing**: a second Gemini step reads the incident list and proposes an order of attention, generic resource types to check, and data gaps (two coordinated AI steps: image assessment, then situation planning).
8. Google Maps embed and "Open in Google Maps" link for the selected incident (no API key needed).
9. CSV and GeoJSON export (coordinates are labelled `operator_entered`).

Google services used: Gemini API, Google Maps (embed), Google Fonts.

## Not implemented (future work)

- Satellite / SAR / ISRO data ingestion, multi-temporal change detection
- Live UAV connection, onboard edge inference, annotated video
- Bounding boxes and automatic georeferencing from GNSS, camera orientation and intrinsics (so **no positional-accuracy claim is made**; the 10 m target is not evaluated)
- Road-network routing, population layers, hospital/shelter databases, resource dispatch
- Image storage (images are analysed and discarded, not saved)
- Authentication

## Files

```
disasterlens/
  index.html          page structure
  style.css           styling (responsive)
  script.js           all frontend logic + Supabase config constants
  api/ai.js           Vercel serverless function, only place that calls Gemini
  supabase.sql        table, RLS policies, sample records
  .env.example        variable names with fake values
  ANTIGRAVITY_RULES.md  rules for AI coding assistants
  PITCH.md            pitch, demo script, judge Q&A
```

## Setup

### 1. Supabase
1. Create a project at https://supabase.com.
2. SQL Editor > New query > paste all of `supabase.sql` > Run. (Safe to re-run; it resets sample rows.)
3. Project Settings > API: copy **Project URL** and the **anon public** key.
4. Open `script.js` and paste them into `SUPABASE_URL` and `SUPABASE_ANON_KEY` at the top.

The anon key is public by design. Safety comes from RLS: visitors can read and insert rows only (no update/delete), and cannot insert rows flagged as samples. These open policies are for a demo only.

### 2. Gemini
1. Create a key at https://aistudio.google.com/apikey.
2. Add it **only** in Vercel as `GEMINI_API_KEY` (never in code or GitHub).
3. Optional `GEMINI_MODEL`. Default is `gemini-3.6-flash`. `gemini-2.0-flash` was shut down on 2026-06-01, so it is not used. If the configured model is missing, `api/ai.js` tries `gemini-3.7-flash` then `gemini-3.5-flash`. Check https://ai.google.dev/gemini-api/docs/models if you see a "model not found" message.

### 3. Run locally
```
npm i -g vercel
vercel dev
```
Create a local `.env` (copy `.env.example`) with `GEMINI_API_KEY` for local runs. Opening `index.html` directly will not work for analysis because `/api/ai` needs the Vercel dev server.

### 4. Run tests
```
node --check api/ai.js script.js tests/test.js
node tests/test.js
```
Runs the zero-dependency unit test suite for `/api/ai` validation/error handling and frontend coordinate, CSV, escaping, and priority-scoring helpers.

### 4. Deploy to Vercel
1. Push the folder to a GitHub repo (`.env` is git-ignored).
2. vercel.com > Add New Project > import the repo. Framework preset: **Other**. No build command.
3. Settings > Environment Variables: add `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`).
4. Deploy. Visit `/api/ai` in the browser: it should show `"configured": true`.
5. Redeploy after changing environment variables.

## Environment variables

| Name | Where | Secret? |
|---|---|---|
| `GEMINI_API_KEY` | Vercel env | Yes |
| `GEMINI_MODEL` | Vercel env (optional) | No |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | constants in `script.js` | No (public) |

## API contract (`POST /api/ai`)

- `{ "action":"assess", "image":{"mimeType":"image/jpeg","data":"<base64>"}, "note":"..." }`
- `{ "action":"briefing", "incidents":[...] }`
- Success: `{ "ok":true, "model":"...", "result":{...} }`. Failure: `{ "ok":false, "error":{"code","message"} }`.
- Error codes: `missing_key`, `invalid_key`, `rate_limit`, `model_not_found`, `bad_image`, `image_too_large`, `bad_json`, `blocked`, `timeout`, `network`, `bad_request`, `server_error`.

## Known limitations

- Counts and severity come from one image and are estimates; Gemini can be wrong. Always verify on the ground.
- Operator-entered coordinates are as accurate as the operator.
- Sample records are demo data.
- Vercel request body limit is about 4.5 MB; images are resized to 1280 px to stay under it.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Banner says Supabase not configured | Paste URL and anon key in `script.js` |
| "Could not load incidents" | Run `supabase.sql`; check URL/key |
| "Could not save" with policy error | Re-run `supabase.sql` |
| `GEMINI_API_KEY is not set` | Add it in Vercel and redeploy |
| "No available Gemini model" | Set `GEMINI_MODEL` to a current Flash model |
| Quota / rate limit | Wait a minute or use a different key |
| Analysis fails locally | Use `vercel dev`, not a plain file server |

## Next steps

1. Bounding boxes via Gemini object detection and a detections table.
2. Georeferencing from drone metadata (GNSS, gimbal angles, intrinsics) with measured error.
3. Before/after image comparison.
4. Real GIS layers (roads, hospitals, shelters) via OpenStreetMap, and routing.
5. Image storage in Supabase Storage and authentication.
