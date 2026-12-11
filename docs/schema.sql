-- Schema of the xmas app, applied to the shared Supabase project "fillsign"
-- through the Supabase connector (migration "xmas_init"). This file mirrors it
-- for review. Every object is prefixed xmas_ because the project hosts other apps.
--
-- Access model: anonymous visitors never talk to these tables directly. Every
-- read and write goes through server functions using the service role, keyed by
-- an httpOnly draft cookie or an unguessable token. RLS is on with no policies.
-- Admin is checked in server code against ADMIN_EMAIL (magic-link session).

-- ---------------------------------------------------------------- enums
create type xmas_branch as enum ('partner', 'child', 'grandchild');
create type xmas_draft_status as enum ('questions', 'generating', 'characters_ready', 'poster_ready', 'preview', 'ordered', 'abandoned');
create type xmas_movie_length as enum ('90s', '120s', '180s');
create type xmas_order_status as enum ('pending_payment', 'paid', 'writing_script', 'review_script', 'animating', 'delivered', 'refunded', 'failed');
create type xmas_job_status as enum ('queued', 'running', 'succeeded', 'failed', 'cancelled');
create type xmas_job_step as enum (
  'story', 'characters', 'poster',                                  -- pre-purchase
  'script', 'keyframes', 'animate', 'narration', 'music', 'song',   -- post-purchase
  'assemble', 'picture_book', 'bedtime_story', 'stocking_card'
);
create type xmas_character_kind as enum ('human', 'dog', 'cat');
create type xmas_character_source as enum ('photo', 'description', 'refusal_fallback');
create type xmas_upload_purpose as enum ('source', 'adjust');
create type xmas_review_status as enum ('pending', 'approved', 'rejected');

-- ---------------------------------------------------------------- drafts
-- One funnel run. Anonymous, keyed by an httpOnly cookie (draft_key, hashed).
create table xmas_drafts (
  id uuid primary key default gen_random_uuid(),
  draft_key_hash text not null unique,           -- sha256 of the cookie value
  preview_token text not null unique default replace(gen_random_uuid()::text, '-', ''), -- /p/[token]
  branch xmas_branch,
  answers jsonb not null default '{}'::jsonb,    -- see src/lib/funnel/types.ts
  current_node text not null default 'who_for',
  status xmas_draft_status not null default 'questions',
  email text,                                     -- stored lowercased
  email_disposable_override boolean not null default false,
  length xmas_movie_length,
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
create index on xmas_drafts (email) where email is not null;
create index on xmas_drafts (status, last_reminder_at);

-- ---------------------------------------------------------------- uploads
-- Every user photo. Source photos are deleted after characters are approved;
-- adjust photos immediately after the redraw. Row stays as an audit record.
create table xmas_uploads (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references xmas_drafts(id) on delete cascade,
  person_key text not null,                       -- partner | me | child | grandma | grandpa | kid_0..5 | dog | cat
  purpose xmas_upload_purpose not null,
  storage_path text not null unique,              -- bucket xmas-uploads (private)
  content_type text not null,
  bytes integer not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on xmas_uploads (draft_id) where deleted_at is null;

-- ---------------------------------------------------------------- story (preview)
create table xmas_stories (
  draft_id uuid primary key references xmas_drafts(id) on delete cascade,
  title text not null,
  tagline text not null,
  synopsis text not null,
  chapters jsonb not null,                        -- [{title, quote, beat}] x5
  poster_scene text,                              -- migration xmas_story_poster_scene
  model text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- characters
-- Canonical reference sheet per person/pet, reused by every later image/video call.
create table xmas_characters (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references xmas_drafts(id) on delete cascade,
  person_key text not null,
  kind xmas_character_kind not null,
  display_name text not null,
  sort_order smallint not null,
  source xmas_character_source not null,
  image_path text,                                -- bucket xmas-media
  status xmas_job_status not null default 'queued',
  progress smallint not null default 0,           -- 0..100, drives the "Drawing {name}" bar
  redraws_used smallint not null default 0 check (redraws_used <= 1),
  refusal_reason text,                            -- shown plainly when we fall back to description
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (draft_id, person_key)
);

create table xmas_posters (
  draft_id uuid primary key references xmas_drafts(id) on delete cascade,
  image_path text,                                -- final poster
  clean_plate_path text,                          -- no-text plate when title fell back to overlay
  title text not null,
  tagline text not null,
  title_overlay boolean not null default false,
  status xmas_job_status not null default 'queued',
  progress smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- orders
create table xmas_orders (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null unique references xmas_drafts(id),
  order_token text not null unique default replace(gen_random_uuid()::text, '-', ''), -- /o/[token]
  share_token text not null unique default replace(gen_random_uuid()::text, '-', ''), -- public share link
  email text,                                     -- from Stripe Checkout; admin/refunds only (migration xmas_order_email_optional)
  status xmas_order_status not null default 'pending_payment',
  length xmas_movie_length not null,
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
create index on xmas_orders (status, script_approved_at);

-- Script versions (one per revision round) and their shots.
create table xmas_scripts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references xmas_orders(id) on delete cascade,
  version smallint not null,
  chapters jsonb not null,                        -- chapter titles + narration for the review screen
  change_requests jsonb,                          -- {chapterIndex: text} that produced the next version
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, version)
);

create table xmas_shots (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null references xmas_scripts(id) on delete cascade,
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
create table xmas_assets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references xmas_orders(id) on delete cascade,
  kind text not null,                             -- mp4_1080 | mp4_720 | poster | song_mp3 | picture_book_pdf | bedtime_mp3 | stocking_card_pdf
  storage_path text not null,
  created_at timestamptz not null default now(),
  unique (order_id, kind)
);

-- ---------------------------------------------------------------- jobs + cost
-- One row per pipeline step (and subject, e.g. a person_key or shot idx).
-- Mirrors Inngest state so the UI shows real progress and admin can rerun.
create table xmas_jobs (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references xmas_drafts(id) on delete cascade,
  order_id uuid references xmas_orders(id) on delete cascade,
  step xmas_job_step not null,
  subject text not null default '',
  status xmas_job_status not null default 'queued',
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
create index on xmas_jobs (order_id);
create index on xmas_jobs (status) where status in ('queued', 'running', 'failed');

create table xmas_costs (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references xmas_drafts(id) on delete cascade,
  order_id uuid references xmas_orders(id) on delete set null,
  job_id uuid references xmas_jobs(id) on delete set null,
  provider text not null,                         -- openai | replicate | lovable_ai | worker
  model text not null,
  units numeric(12,3) not null,
  unit text not null,                             -- tokens | images | seconds | characters
  usd numeric(10,4) not null,
  created_at timestamptz not null default now()
);
create index on xmas_costs (draft_id);
create index on xmas_costs (order_id);

-- ---------------------------------------------------------------- reviews (no seeds, ever)
create table xmas_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references xmas_orders(id) on delete set null,
  author_name text not null,                      -- "Christopher K."
  relation_label text not null,                   -- "Movie for his wife"
  rating smallint not null check (rating between 1 and 5),
  title text not null,
  body text not null,
  image_path text,
  verified boolean not null default false,        -- true only when order_id is a delivered order
  status xmas_review_status not null default 'pending',
  moderated_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- email + consent + limits
create table xmas_email_events (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid references xmas_drafts(id) on delete cascade,
  order_id uuid references xmas_orders(id) on delete cascade,
  kind text not null,                             -- preview | nudge_1..3 | deadline | script_ready | delivered | admin_late_alert
  resend_id text,
  sent_at timestamptz not null default now(),
  unique (draft_id, kind)
);

create table xmas_consents (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  analytics boolean not null,
  ads boolean not null,
  policy_version text not null,
  created_at timestamptz not null default now()
);

create table xmas_rate_limits (
  key text not null,                              -- e.g. 'gen:ip:<hash>' | 'gen:draft:<id>' | 'redraw:<draft>'
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

-- ---------------------------------------------------------------- RLS
-- Service role only (server functions). No client policies, like the other apps here.
alter table xmas_drafts enable row level security;
alter table xmas_uploads enable row level security;
alter table xmas_stories enable row level security;
alter table xmas_characters enable row level security;
alter table xmas_posters enable row level security;
alter table xmas_orders enable row level security;
alter table xmas_scripts enable row level security;
alter table xmas_shots enable row level security;
alter table xmas_assets enable row level security;
alter table xmas_jobs enable row level security;
alter table xmas_costs enable row level security;
alter table xmas_reviews enable row level security;
alter table xmas_email_events enable row level security;
alter table xmas_consents enable row level security;
alter table xmas_rate_limits enable row level security;

comment on table xmas_drafts is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_uploads is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_stories is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_characters is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_posters is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_orders is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_scripts is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_shots is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_assets is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_jobs is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_costs is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_reviews is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_email_events is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_consents is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';
comment on table xmas_rate_limits is 'xmas: christmas movie gift app. Service role only, via server functions; no client policies.';

-- ---------------------------------------------------------------- updated_at
create or replace function xmas_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger xmas_t_drafts before update on xmas_drafts for each row execute function xmas_touch_updated_at();
create trigger xmas_t_characters before update on xmas_characters for each row execute function xmas_touch_updated_at();
create trigger xmas_t_posters before update on xmas_posters for each row execute function xmas_touch_updated_at();
create trigger xmas_t_orders before update on xmas_orders for each row execute function xmas_touch_updated_at();
create trigger xmas_t_jobs before update on xmas_jobs for each row execute function xmas_touch_updated_at();

-- ---------------------------------------------------------------- storage
-- Private buckets, served via short-lived signed URLs from server functions:
--   xmas-uploads : user photos  <draft_id>/<person_key>/<uuid>.<ext>
--   xmas-media   : generated    <draft_id>/...  and  orders/<order_id>/...
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('xmas-uploads', 'xmas-uploads', false, 15728640, array['image/jpeg','image/png','image/webp','image/heic','image/heif']),
  ('xmas-media', 'xmas-media', false, null, null)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- migration xmas_pipeline
-- Post-purchase pipeline (stages 5-7).
alter type public.xmas_job_step add value if not exists 'hero';
alter table public.xmas_jobs
  add column if not exists external_id text,     -- Replicate prediction id while running
  add column if not exists output jsonb;         -- step result (e.g. bedtime story parts)
create index if not exists xmas_jobs_external_id_idx on public.xmas_jobs (external_id) where external_id is not null;
alter table public.xmas_posters add column if not exists hero_path text;
alter table public.xmas_orders add column if not exists comped boolean not null default false;

-- ---------------------------------------------------------------- migration xmas_tick_cron
-- Every minute pg_cron pokes /tick, which pumps open orders. The key lives in
-- Vault as 'xmas_internal_key' (same value as the XMAS_INTERNAL_KEY function secret).
select cron.schedule('xmas_tick', '* * * * *', $$
  select net.http_post(
    url := 'https://qxicmbqqyedtggaowvrr.supabase.co/functions/v1/xmas-api/tick',
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'x-internal-key', (select decrypted_secret from vault.decrypted_secrets where name = 'xmas_internal_key')),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);

-- migration xmas_media_size_limit (2026-12-11)
-- The project-wide storage upload limit was raised from 50 MB to 1 GB
-- (Management API, storage config fileSizeLimit = 1073741824). Only the
-- xmas-media bucket gets an explicit cap; other apps' buckets are untouched.
update storage.buckets set file_size_limit = 1073741824 where id = 'xmas-media';

-- migration xmas_shot_direction (2026-12-11)
-- Per-shot direction from the director's pass: motivated lighting, the characters'
-- acting, and the shot's energy (1 calm .. 5 peak), which shapes the score.
-- duration_s now varies per shot (2 to 10 s) instead of a fixed 6 s.
alter table public.xmas_shots
  add column if not exists lighting text not null default '',
  add column if not exists performance text not null default '',
  add column if not exists energy smallint not null default 3 check (energy between 1 and 5);

-- migration xmas_settings_free_orders (2026-12-11)
-- Owner settings. free_orders_left: while above 0, a checkout from a browser signed in
-- to /admin skips Stripe and makes a comped order (testing mode); each one takes one.
create table if not exists public.xmas_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.xmas_settings enable row level security;
insert into public.xmas_settings (key, value) values ('free_orders_left', '3'::jsonb)
  on conflict (key) do nothing;
create or replace function public.xmas_take_free_order() returns boolean
language plpgsql security definer set search_path = public as $$
declare left_now int;
begin
  update xmas_settings
     set value = to_jsonb((value)::int - 1), updated_at = now()
   where key = 'free_orders_left' and (value)::int > 0
  returning (value)::int into left_now;
  return found;
end $$;
revoke all on function public.xmas_take_free_order() from public, anon, authenticated;
