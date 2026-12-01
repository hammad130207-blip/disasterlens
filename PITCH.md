# DisasterLens - Pitch

## One-line pitch
Turn a single disaster photo into a structured, explainable damage assessment and a prioritised response briefing in seconds, powered by Google Gemini.

## Problem
After a flood or landslide, responders receive piles of images from drones, phones and field teams. Reading each one, judging severity, and deciding where to go first is slow and inconsistent, and delays cost lives.

## Solution
DisasterLens lets an operator upload an image and enter where it was taken. Google Gemini (multimodal) reads the image and returns what is visibly present: disaster type, damage, people, buildings, vehicles, severity, confidence and actionable recommendations with reasons. A transparent scoring rule ranks the incident, and a second Gemini step turns all incidents into a prioritised briefing. Everything is saved to Supabase, shown on a dashboard and Google Maps, and exportable as CSV/GeoJSON.

## Why AI is useful
- Gemini understands both the image and the operator's text note in one call.
- It gives structured, consistent output on every image, which humans under stress struggle to do.
- A second AI step reasons across many incidents (ordering, resource types, data gaps), which is the planning half of an agentic workflow.

## Impact
Faster triage, a consistent record with timestamps and coordinates, data that GIS tools can open (GeoJSON), and a clear "why this is high priority" explanation for every decision.

## Honest limitations
- One image per assessment. Counts are conservative estimates, not verified.
- Coordinates are typed by the operator. Automatic georeferencing from drone GNSS and camera metadata is **not built**, and the 10 m accuracy target is **not evaluated**.
- No satellite/SAR ingestion, annotated video, edge deployment, or real road/hospital data yet.
- Priority score is a simple rule, not a full multi-agent system.

Future: bounding boxes, drone-metadata georeferencing with measured error, before/after comparison, OpenStreetMap roads and facilities, routing.

## Two-minute demo script
1. (0:00) Open the live link. "This is DisasterLens. The dashboard already has demo incidents, tagged SAMPLE." Point at stats.
2. (0:20) Click a sample incident: the Google Maps pin loads.
3. (0:35) Upload a flood image. Type latitude and longitude. Add a note: "Main road blocked". Tick access disrupted.
4. (0:50) Press Analyse. "Gemini reads the image."
5. (1:05) Walk through the result: type, severity, visible counts, damage, recommendations and the reasons behind the priority score. "Coordinates are operator-entered, and AI counts are estimates; we label that."
6. (1:25) Press Save. The new incident appears on top of the dashboard.
7. (1:35) Press Generate briefing: Gemini ranks the incidents and lists data gaps.
8. (1:50) Export GeoJSON. Close with limitations and the roadmap.

## Likely judge questions
1. **Is the AI really analysing the image?** Yes. The image goes to Google Gemini through a server function and the answer is parsed into a fixed schema. Seeded rows are labelled SAMPLE and never presented as detections.
2. **How do you get locations?** The operator enters them. Georeferencing from drone GNSS, camera orientation and intrinsics is future work; we make no accuracy claim.
3. **Is this agentic?** Partly. Two coordinated AI steps (image assessment, then cross-incident briefing) plus a rule-based scorer. It is not a full autonomous multi-agent system.
4. **How do you avoid hallucination?** Prompt rules limit output to visible evidence, counts are conservative, Gemini states confidence and limitations, output is validated, and a human decides.
5. **Is the API key safe?** The Gemini key exists only in Vercel environment variables and is used by one serverless function. The Supabase anon key is public by design and protected by RLS (read/insert only).
