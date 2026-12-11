-- Proposed schema. Reference only: Lovable applies it as a migration
-- (AGENTS.md: never edit supabase/migrations by hand).
--
-- Access model: anonymous visitors never talk to these tables directly. Every
-- read and write goes through server functions using the service role, keyed by
-- an httpOnly draft cookie or an unguessable token. RLS is on everywhere with
-- no anon/authenticated policies, except public read of approved reviews and
-- admin read via is_admin().

create extension if not exists citext;

-- ---------------------------------------------------------------- enums
create type branch as enum ('partner', 'child', 'grandchild');
create type draft_status as enum ('questions', 'generating', 'characters_ready', 'poster_ready', 'preview', 'ordered', 'abandoned');
create type movie_length as enum ('90s', '120s', '180s');
create type order_status as enum ('pending_payment', 'paid', 'writing_script', 'review_script', 'animating', 'delivered', 'refunded', 'failed');
create type job_status as enum ('queued', 'running', 'succeeded', 'failed', 'cancelled');
create type job_step as enum (
  'story', 'characters', 'poster',                                  -- pre-purchase
  'script', 'keyframes', 'animate', 'narration', 'music', 'song',   -- post-purchase
  'assemble', 'picture_book', 'bedtime_story', 'stocking_card'
);
create type character_kind as enum ('human', 'dog', 'cat');
create type character_source as enum ('photo', 'description', 'refusal_fallback');
create type upload_purpose as enum ('source', 'adjust');
create type review_status as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------- drafts
-- One funnel run. Anonymous, keyed by an httpOnly cookie (draft_key, hashed).
create table drafts (
  id uuid primary key default gen_random_uuid(),
  draft_key_hash text not null unique,           -- sha256 of the cookie value
  preview_token text not null unique default encode(gen_random_bytes(18), 'base64url'), -- /p/[token]
  branch branch,
  answers jsonb not null default '{}'::jsonb,    -- see src/lib/funnel/types.ts
  current_node text not null default 'who_for',
  status draft_status not null default 'questions',
  email citext,
  email_disposable_override boolean not null default false,
  length movie_length,
  ip_hash text,                                   -- rate limiting, no raw IPs stored
  turnstile_verified_at timestamptz,
  generation_started_at timestamptz,
  reminders_sent smallint not null default 0,     -- max 3 nudges
  last_reminder_at timestamptz,
  deadline_reminder_sent_at timestamptz,          -- 1 before ORDER_DEADLINE
  unsubscribed_at timestamptz,
  source_photos_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on drafts (email) where email is not null;
create index on drafts (status, last_reminder_at);

-- ---------------------------------------------------------------- uploads
-- Every user photo. Source photos are deleted after characters are approved;
-- adjust photos immediately after the redraw. Row stays as an audit record.
create table uploads (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references drafts(id) on delete cascade,
  person_key text not null,                       -- partner | me | child | grandma | grandpa | kid_0..5 | dog | cat
  purpose upload_purpose not null,
  storage_path text not null unique,              -- bucket "uploads" (private)
  content_type text not null,
  bytes integer not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on uploads (draft_id) where deleted_at is null;

-- ---------------------------------------------------------------- story (preview)
create table stories (
  draft_id uuid primary key references drafts(id) on delete cascade,
  title text not null,
  tagline text not null,
  synopsis text not null,
  chapters jsonb not null,                        -- [{title, quote, beat}] x5
  model text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- characters
-- Canonical reference sheet per person/pet, reused by every later image/video call.
create table characters (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references drafts(id) on delete cascade,
  person_key text not null,
  kind character_kind not null,
  display_name text not null,
  sort_order smallint not null,
  source character_source not null,
  image_path text,                                -- bucket "media"
  status job_status not null default 'queued',
  progress smallint not null default 0,           -- 0..100, drives the "Drawing {name}" bar
  redraws_used smallint not null default 0 check (redraws_used <= 1),
  refusal_reason text,                            -- shown plainly when we fall back to description
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (draft_id, person_key)
);

create table posters (
  draft_id uuid primary key references drafts(id) on delete cascade,
  image_path text,                                -- final poster
  clean_plate_path text,                          -- no-text plate when title fell back to overlay
  title text not null,
  tagline text not null,
  title_overlay boolean not null default false,
  status job_status not null default 'queued',
  progress smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- orders
create table orders (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null unique references drafts(id),
  order_token text not null unique default encode(gen_random_bytes(18), 'base64url'), -- /o/[token]
  share_token text not null unique default encode(gen_random_bytes(12), 'base64url'), -- public share link
  email citext not null,
  status order_status not null default 'pending_payment',
  length movie_length not null,
  addons text[] not null default '{}',            -- song | picture_book | letter | bedtime_story ("bundle" expanded)
  extra_kids smallint not null default 0,
  line_items jsonb not null,                      -- server-computed snapshot from lib/pricing.ts
  amount_cents integer not null,
  currency text not null default 'usd',
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text unique,
  paid_at timestamptz,
  script_ready_at timestamptz,
  script_approved_at timestamptz,
  revision_rounds smallint not null default 0 check (revision_rounds <= 2),
  letter_text text,
  delivered_at timestamptz,
  late_alert_sent_at timestamptz,                 -- admin alert when > 20h after approval
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on orders (status, script_approved_at);

-- Script versions (one per revision round) and their shots.
create table scripts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  version smallint not null,
  chapters jsonb not null,                        -- chapter titles + narration for the review screen
  change_requests jsonb,                          -- {chapterIndex: text} that produced the next version
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, version)
);

create table shots (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null references scripts(id) on delete cascade,
  idx smallint not null,
  chapter smallint not null check (chapter between 1 and 5),
  duration_s numeric(4,1) not null,
  characters text[] not null,                     -- person_keys present
  setting text not null,
  camera text not null,
  action text not null,
  narration text not null,
  keyframe_path text,
  clip_path text,
  narration_path text,
  created_at timestamptz not null default now(),
  unique (script_id, idx)
);

-- Delivered files.
create table assets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  kind text not null,                             -- mp4_1080 | mp4_720 | poster | song_mp3 | picture_book_pdf | bedtime_mp3 | stocking_card_pdf
  storage_path text not null,
  created_at timestamptz not null default now(),
  unique (order_id, kind)
);

-- ---------------------------------------------------------------- jobs + cost
-- One row per pipeline step (and subject, e.g. a person_key or shot idx).
-- Mirrors Inngest state so the UI shows real progress and admin can rerun.
create table jobs (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references drafts(id) on delete cascade,
  order_id uuid references orders(id) on delete cascade,
  step job_step not null,
  subject text not null default '',
  status job_status not null default 'queued',
  progress smallint not null default 0,
  attempts smallint not null default 0,
  error text,
  run_id text,                                    -- Inngest run id
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (draft_id, step, subject)
);
create index on jobs (order_id);
create index on jobs (status) where status in ('queued', 'running', 'failed');

create table costs (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references drafts(id) on delete cascade,
  order_id uuid references orders(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  provider text not null,                         -- openai | replicate | lovable_ai | worker
  model text not null,
  units numeric(12,3) not null,
  unit text not null,                             -- tokens | images | seconds | characters
  usd numeric(10,4) not null,
  created_at timestamptz not null default now()
);
create index on costs (draft_id);
create index on costs (order_id);

-- ---------------------------------------------------------------- reviews (no seeds, ever)
create table reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete set null,
  author_name text not null,                      -- "Christopher K."
  relation_label text not null,                   -- "Movie for his wife"
  rating smallint not null check (rating between 1 and 5),
  title text not null,
  body text not null,
  image_path text,
  verified boolean not null default false,        -- true only when order_id is a delivered order
  status review_status not null default 'pending',
  moderated_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- email + consent + limits
create table email_events (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid references drafts(id) on delete cascade,
  order_id uuid references orders(id) on delete cascade,
  kind text not null,                             -- preview | nudge_1..3 | deadline | script_ready | delivered | admin_late_alert
  resend_id text,
  sent_at timestamptz not null default now(),
  unique (draft_id, kind)
);

create table consents (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  analytics boolean not null,
  ads boolean not null,
  policy_version text not null,
  created_at timestamptz not null default now()
);

create table rate_limits (
  key text not null,                              -- e.g. 'gen:ip:<hash>' | 'gen:draft:<id>' | 'redraw:<draft>'
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------- admin
-- Admin = the signed-in (magic link) user whose email matches ADMIN_EMAIL.
create table admins (email citext primary key);
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where email = (auth.jwt() ->> 'email'));
$$;

-- ---------------------------------------------------------------- RLS
alter table drafts enable row level security;
alter table uploads enable row level security;
alter table stories enable row level security;
alter table characters enable row level security;
alter table posters enable row level security;
alter table orders enable row level security;
alter table scripts enable row level security;
alter table shots enable row level security;
alter table assets enable row level security;
alter table jobs enable row level security;
alter table costs enable row level security;
alter table reviews enable row level security;
alter table email_events enable row level security;
alter table consents enable row level security;
alter table rate_limits enable row level security;
alter table admins enable row level security;

create policy "public reads approved reviews" on reviews for select using (status = 'approved');
-- Admin read on operational tables (writes go through server functions).
create policy "admin read drafts" on drafts for select to authenticated using (is_admin());
create policy "admin read orders" on orders for select to authenticated using (is_admin());
create policy "admin read jobs" on jobs for select to authenticated using (is_admin());
create policy "admin read costs" on costs for select to authenticated using (is_admin());
create policy "admin all reviews" on reviews for all to authenticated using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------- updated_at
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger t_drafts before update on drafts for each row execute function touch_updated_at();
create trigger t_characters before update on characters for each row execute function touch_updated_at();
create trigger t_posters before update on posters for each row execute function touch_updated_at();
create trigger t_orders before update on orders for each row execute function touch_updated_at();
create trigger t_jobs before update on jobs for each row execute function touch_updated_at();

-- ---------------------------------------------------------------- storage
-- Buckets (both private; served via short-lived signed URLs from server functions):
--   uploads : user photos  uploads/<draft_id>/<person_key>/<uuid>.<ext>
--   media   : generated    media/<draft_id>/...  and  media/orders/<order_id>/...
