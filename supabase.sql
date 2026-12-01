-- DisasterLens: run this whole file in Supabase > SQL Editor > New query > Run.
-- Safe to re-run: the table is created only if missing, policies are recreated,
-- and sample rows are replaced.
--
-- WARNING: the open policies below are ONLY for a public hackathon demo.
-- Anyone with the site URL can read and add incidents. Do not store real
-- sensitive data. For production, add authentication and restrict policies.

create extension if not exists pgcrypto;

create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  title text not null check (char_length(title) between 1 and 100),
  disaster_type text not null check (disaster_type in ('flood','earthquake','cyclone','landslide','fire','other','unclear')),
  severity text not null check (severity in ('low','moderate','high','critical')),
  confidence numeric not null default 0.5 check (confidence >= 0 and confidence <= 1),
  summary text not null check (char_length(summary) <= 800),
  people integer not null default 0 check (people between 0 and 100000),
  buildings integer not null default 0 check (buildings between 0 and 100000),
  vehicles integer not null default 0 check (vehicles between 0 and 100000),
  visible_damage jsonb not null default '[]'::jsonb,
  access_issues jsonb not null default '[]'::jsonb,
  access_reported boolean not null default false,
  recommendations jsonb not null default '[]'::jsonb,
  limitations text,
  operator_note text check (operator_note is null or char_length(operator_note) <= 500),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  coord_source text not null default 'operator_entered',
  priority_score integer not null default 0 check (priority_score between 0 and 200),
  priority_level text not null default 'Low' check (priority_level in ('High','Medium','Low')),
  priority_reasons jsonb not null default '[]'::jsonb,
  ai_model text,
  is_sample boolean not null default false
);

create index if not exists incidents_created_at_idx on public.incidents (created_at desc);

grant usage on schema public to anon, authenticated;
grant select, insert on table public.incidents to anon, authenticated;

alter table public.incidents enable row level security;

drop policy if exists "demo read incidents" on public.incidents;
drop policy if exists "demo insert incidents" on public.incidents;

create policy "demo read incidents" on public.incidents
  for select to anon, authenticated using (true);

-- Inserts are allowed, but demo rows cannot be flagged as samples by visitors.
create policy "demo insert incidents" on public.incidents
  for insert to anon, authenticated with check (is_sample = false);

-- No update or delete policies: visitors cannot change or remove records.

-- Sample / demo records (clearly flagged is_sample = true; not real events).
delete from public.incidents where is_sample = true;

insert into public.incidents
  (title, disaster_type, severity, confidence, summary, people, buildings, vehicles, visible_damage, access_issues, access_reported, recommendations, limitations, latitude, longitude, priority_score, priority_level, priority_reasons, ai_model, is_sample, created_at)
values
('Riverside flooding, residential block', 'flood', 'high', 0.82,
 'Sample record: floodwater covering streets with several houses partly submerged.',
 6, 14, 3, '["Streets under water","Houses partly submerged"]'::jsonb, '["Main road under water"]'::jsonb, true,
 '[{"action":"Send boats to check upper floors","reason":"People visible near flooded buildings"},{"action":"Open an alternate access route","reason":"Main road is under water"}]'::jsonb,
 'Sample data. Water depth cannot be judged from one image.', 13.0827, 80.2707, 66, 'High',
 '["High severity (+25)","6 people visible (+30)","14 affected buildings (+15)"]'::jsonb, 'sample', true, now() - interval '3 days'),
('Low-lying market area waterlogged', 'flood', 'moderate', 0.74,
 'Sample record: standing water around market stalls, vehicles partly stuck.',
 2, 5, 7, '["Standing water","Stalled vehicles"]'::jsonb, '[]'::jsonb, false,
 '[{"action":"Deploy pumps to the market area","reason":"Standing water around stalls"}]'::jsonb,
 'Sample data.', 13.0674, 80.2376, 28, 'Medium',
 '["Moderate severity (+10)","2 people visible (+10)","5 affected buildings (+5)"]'::jsonb, 'sample', true, now() - interval '3 days' + interval '2 hours'),
('Hillside landslide blocking road', 'landslide', 'critical', 0.7,
 'Sample record: debris across a hill road with a damaged retaining wall.',
 0, 2, 1, '["Debris on road","Damaged retaining wall"]'::jsonb, '["Road fully blocked by debris"]'::jsonb, true,
 '[{"action":"Send earth-moving equipment","reason":"Road fully blocked"},{"action":"Check houses below the slope","reason":"Slope may still be unstable"}]'::jsonb,
 'Sample data.', 11.4102, 76.695, 62, 'High',
 '["Critical severity (+40)","2 affected buildings (+2)","Access reported disrupted (+10)"]'::jsonb, 'sample', true, now() - interval '2 days'),
('Coastal village after cyclone', 'cyclone', 'high', 0.78,
 'Sample record: roofs damaged and fallen trees across a coastal village lane.',
 4, 22, 2, '["Roofs damaged","Fallen trees"]'::jsonb, '["Fallen trees block lane"]'::jsonb, false,
 '[{"action":"Clear fallen trees from lanes","reason":"Lane is blocked"},{"action":"Check for injured residents","reason":"People visible near damaged houses"}]'::jsonb,
 'Sample data.', 10.7905, 79.8428, 65, 'High',
 '["High severity (+25)","4 people visible (+20)","22 affected buildings (+15)","Access obstruction visible (+5)"]'::jsonb, 'sample', true, now() - interval '1 day'),
('Warehouse fire, industrial zone', 'fire', 'moderate', 0.66,
 'Sample record: smoke rising from a warehouse roof, no people clearly visible.',
 0, 1, 4, '["Smoke from roof"]'::jsonb, '[]'::jsonb, false,
 '[{"action":"Keep vehicles away from the wind-facing side","reason":"Smoke is drifting over the road"}]'::jsonb,
 'Sample data.', 12.9716, 77.5946, 11, 'Low',
 '["Moderate severity (+10)","1 affected building (+1)"]'::jsonb, 'sample', true, now() - interval '12 hours');
