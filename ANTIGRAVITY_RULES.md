# Rules for Antigravity / AI coding assistants

Read `README.md` first, then follow these rules.

## Fixed stack (do not change)
- Frontend: plain HTML, one `style.css`, vanilla JS in `script.js`. No frameworks, no Tailwind, no build step.
- Data: Supabase Postgres via the `supabase-js` CDN build, with RLS enabled.
- AI: Google Gemini only, called only from `api/ai.js` (Vercel serverless).
- Hosting: Vercel, static files plus `/api`.
- No login.

## Files and flow to preserve
Files: `index.html`, `style.css`, `script.js`, `api/ai.js`, `supabase.sql`, `.env.example`, `.gitignore`, `README.md`, `ANTIGRAVITY_RULES.md`, `PITCH.md`.

Core flow: upload image -> enter lat/lng -> `/api/ai` (assess) -> result panel -> save to Supabase -> dashboard refresh. Secondary: Gemini briefing, Google Maps embed, CSV/GeoJSON export.

Keep one JSON schema across the Gemini prompt, `normalizeAssessment` in `api/ai.js`, the frontend render code and the `incidents` table. If you change a field, change all four plus the README.

## Secrets
- `GEMINI_API_KEY` lives only in Vercel env vars or a local git-ignored `.env`.
- Never put it in frontend code, HTML, SQL, README, commits or logs.
- The Supabase URL and anon key are public and live in constants at the top of `script.js`. This is only safe because RLS is on. Never use the service-role key anywhere.

## Honesty rules
- Coordinates are **operator-entered**. Never describe them as AI-derived or imply GNSS/camera georeferencing exists.
- Do not claim satellite ingestion, annotated video, edge deployment, bounding boxes, routing or <=10 m accuracy unless genuinely built and measured.
- Counts are conservative AI estimates from one image. Keep the labels that separate: image evidence, AI estimate, user-entered data.
- Seeded records stay flagged `is_sample = true` and show a SAMPLE tag.
- The priority score is a simple rule-based function; do not call it a multi-agent system.

## Code rules
- Escape all AI-generated and user text before inserting into HTML (`esc()` in `script.js`).
- Keep loading, empty and error states for every async action. Every visible button must work.
- No TODOs, fake controls or placeholder text.
- Default model must be one that currently exists; never use `gemini-2.0-flash` (shut down 2026-06-01).

## Testing requirements (before any commit)
1. `node --check api/ai.js script.js` passes.
2. Run `vercel dev`; the dashboard shows sample records.
3. Upload a real disaster image with valid coordinates -> assessment appears.
4. Save -> record appears at the top of the dashboard after refresh.
5. Test errors: no image, bad coordinates, wrong file type, missing `GEMINI_API_KEY`.
6. Briefing, CSV and GeoJSON buttons work. Check at phone width (about 375 px).

Fix bugs before adding features.
