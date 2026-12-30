-- My Brain tables in the shared Supabase project "ichilov-shifts" (ref lazetoxdzwgsmpbivfmy).
-- Everything for this app is prefixed brain_. Nothing else in that project is touched.
-- Tables have RLS on, no policies, and no grants to anon/authenticated: all access goes through
-- SECURITY DEFINER functions (brain_*) that check the personal code (bcrypt hash in brain_settings).
-- Function bodies live in the database; read them with:
--   select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--   where n.nspname = 'public' and (p.proname like 'brain\_%' or p.proname = '_brain_num');

create table public.brain_settings (
  id smallint primary key default 1 check (id = 1),
  code_hash text,                                   -- bcrypt of the personal code; null until first setup
  feed_token text not null default encode(extensions.gen_random_bytes(18), 'hex'), -- for the calendar feed URL
  goals jsonb not null default '{"kcal":2500,"protein":185,"carbs":270,"fat":75,"gym_per_week":3}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.brain_areas (                   -- the parts of the brain; add rows to add areas
  key text primary key, name text not null, emoji text not null default '•', color text not null default '#8b5cf6',
  sort int not null default 100, keywords text[] not null default '{}', active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.brain_items (                   -- one row per thing in the brain
  id uuid primary key default gen_random_uuid(),
  area text not null references public.brain_areas(key) on update cascade,
  kind text not null default 'note',                -- task | event | exam | deadline | meal | log | template | idea | insight | note
  title text not null, body text not null default '',
  data jsonb not null default '{}'::jsonb,          -- meal macros {kcal,protein,carbs,fat,needs_estimate}, workout {workout, exercises}, ...
  day date, at_time time, end_time time,            -- local Israel date/time
  done boolean not null default false, done_at timestamptz,
  source text not null default 'app',               -- app | text | voice | claude | import | shortcut
  ext_id text unique, archived boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index brain_items_area_idx on public.brain_items(area, archived, day);

create table public.brain_health (                  -- Apple Watch / Health numbers, one per day and metric
  day date not null, metric text not null, value numeric not null, unit text not null default '',
  source text not null default 'shortcut', updated_at timestamptz not null default now(),
  primary key (day, metric)
);

alter table public.brain_settings enable row level security;
alter table public.brain_areas enable row level security;
alter table public.brain_items enable row level security;
alter table public.brain_health enable row level security;
revoke all on public.brain_settings, public.brain_areas, public.brain_items, public.brain_health from anon, authenticated;

-- Functions callable with the publishable key (each checks the code):
--   brain_status() · brain_setup(code) · brain_check(code) · brain_change_code(code, new)
--   brain_get(code) · brain_save_item(code, item jsonb) · brain_delete_item(code, id)
--   brain_set_goals(code, goals jsonb) · brain_save_area(code, area jsonb)
--   brain_ingest_health(code, payload jsonb)   -- from the iOS Shortcut
--   brain_feed(feed_token, id uuid default null) -- used by the brain-ics edge function
