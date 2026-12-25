-- AI Affiliate Agency HQ. Timestamps are UTC; week_start is the Monday (local date) of a production week.
create extension if not exists pgcrypto;

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  role text not null default 'viewer' check (role in ('owner', 'viewer')),
  created_at timestamptz not null default now()
);

create table public.company_settings (
  id smallint primary key default 1 check (id = 1),
  company_name text not null default 'AI Affiliate Agency',
  timezone text not null default 'Asia/Kuala_Lumpur',
  autonomy_enabled boolean not null default false,
  production_slots text[] not null default array['08:00', '14:00', '20:00'],
  weekly_video_target smallint not null default 21 check (weekly_video_target between 1 and 70),
  weekly_research_target smallint not null default 50 check (weekly_research_target between 1 and 500),
  shortlist_size smallint not null default 10 check (shortlist_size between 1 and 50),
  recommend_size smallint not null default 5 check (recommend_size between 1 and 20),
  research_focus text not null default 'home and kitchen, beauty tools, phone accessories, Muslim fashion, mother and baby',
  min_product_score numeric(5, 2) not null default 30,
  score_weights jsonb not null default
    '{"demand":25,"momentum":20,"commission":20,"competition":15,"content":10,"pricing":10}',
  max_meeting_rounds smallint not null default 2 check (max_meeting_rounds between 1 and 4),
  monthly_budget_myr numeric(10, 2) not null default 100 check (monthly_budget_myr >= 0),
  usd_to_myr numeric(8, 4) not null default 4.5 check (usd_to_myr > 0),
  file_retention_days integer not null default 30 check (file_retention_days >= 1),
  updated_at timestamptz not null default now()
);

create table public.ai_employees (
  id text primary key,
  name text not null,
  job_title text not null,
  responsibilities text not null,
  sort_order smallint not null,
  last_active_at timestamptz
);

-- The durable job queue. The unique idempotency_key means a piece of scheduled work is queued at most once.
create table public.ai_tasks (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null references public.ai_employees (id),
  type text not null,
  title text not null,
  payload jsonb not null default '{}',
  result jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'blocked', 'cancelled')),
  priority smallint not null default 5,
  attempts smallint not null default 0,
  max_attempts smallint not null default 3,
  run_after timestamptz not null default now(),
  locked_by text,
  heartbeat_at timestamptz,
  idempotency_key text unique,
  error text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_tasks_claim_idx on public.ai_tasks (priority, run_after) where status = 'queued';
create index ai_tasks_running_idx on public.ai_tasks (heartbeat_at) where status = 'running';
create index on public.ai_tasks (employee_id, status, created_at desc);
create index on public.ai_tasks (status, updated_at desc);

create table public.ai_activity_logs (
  id bigint generated always as identity primary key,
  employee_id text references public.ai_employees (id),
  task_id uuid references public.ai_tasks (id) on delete set null,
  level text not null default 'info' check (level in ('info', 'success', 'warning', 'error')),
  message text not null,
  created_at timestamptz not null default now()
);
create index on public.ai_activity_logs (created_at desc);
create index on public.ai_activity_logs (employee_id, created_at desc);
create index on public.ai_activity_logs (task_id);

-- Research ------------------------------------------------------------------------------

create table public.products (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  external_id text not null,
  name text not null,
  category text,
  shop_name text,
  product_url text,
  image_url text,
  price_myr numeric(10, 2) check (price_myr > 0),
  commission_rate numeric(6, 3) check (commission_rate between 0 and 100),
  stage text not null default 'researched' check (stage in ('researched', 'shortlisted', 'recommended', 'rejected', 'archived')),
  stage_reasons text[] not null default '{}',
  -- The CEO's choice overrides the ranking: 'picked' is always produced, 'dropped' never is.
  ceo_decision text check (ceo_decision in ('picked', 'dropped')),
  -- [{text, source, recorded_at}]: the only product claims a script may use.
  verified_facts jsonb not null default '[]',
  -- Market Analyst's judgement. Always shown as an AI estimate, never as data.
  analysis jsonb,
  analysed_at timestamptz,
  last_researched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);
create index on public.products (stage);
create index on public.products (last_researched_at desc);

-- One row per observation. NULL means "not available", never zero.
create table public.product_research (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  source text not null,
  source_url text,
  price_myr numeric(10, 2),
  commission_rate numeric(6, 3),
  units_sold_7d integer check (units_sold_7d >= 0),
  units_sold_30d integer check (units_sold_30d >= 0),
  units_sold_total integer check (units_sold_total >= 0),
  growth_pct_7d numeric(10, 2),
  creator_count integer check (creator_count >= 0),
  video_count integer check (video_count >= 0),
  rating numeric(3, 2) check (rating between 0 and 5),
  review_count integer check (review_count >= 0),
  evidence jsonb not null default '[]',
  captured_at timestamptz not null default now()
);
create index on public.product_research (product_id, captured_at desc);
create index on public.product_research (captured_at desc);

create table public.product_scores (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  total numeric(5, 2) not null check (total between 0 and 100),
  evidence_coverage numeric(4, 3) not null,
  -- {demand: {score, weight, points, why}, ...}
  breakdown jsonb not null,
  created_at timestamptz not null default now()
);
create index on public.product_scores (product_id, created_at desc);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete cascade,
  kind text not null check (kind in ('product_image', 'product_video', 'music')),
  storage_path text not null unique,
  mime_type text not null,
  rights_basis text not null check (rights_basis in ('owner_created', 'seller_authorized', 'affiliate_program', 'licensed')),
  rights_note text not null,
  created_at timestamptz not null default now()
);
create index on public.media_assets (product_id, kind);

-- Collaboration room ------------------------------------------------------------------------

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('chat', 'team', 'concepts')),
  title text not null,
  employee_id text references public.ai_employees (id), -- for one-to-one chats
  product_id uuid references public.products (id) on delete cascade,
  video_id uuid,
  max_rounds smallint not null default 2,
  status text not null default 'idle' check (status in ('idle', 'queued', 'running', 'failed', 'blocked')),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.meetings (updated_at desc);
create index on public.meetings (product_id);
create index on public.meetings (video_id);
create index on public.meetings (employee_id);

create table public.meeting_messages (
  id bigint generated always as identity primary key,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  author text not null, -- 'ceo' or an ai_employees id
  kind text not null default 'message' check (kind in ('message', 'plan', 'summary')),
  content text not null,
  data jsonb,
  engine text,
  model text,
  created_at timestamptz not null default now()
);
create index on public.meeting_messages (meeting_id, id);

create table public.meeting_actions (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  employee_id text not null references public.ai_employees (id),
  description text not null,
  action text not null default 'note' check (action in ('note', 'research', 'produce_product', 'revise_video')),
  params jsonb not null default '{}',
  status text not null default 'proposed' check (status in ('proposed', 'started', 'dismissed')),
  task_id uuid references public.ai_tasks (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.meeting_actions (meeting_id);
create index on public.meeting_actions (employee_id);
create index on public.meeting_actions (task_id);

-- Production & Video Bank ---------------------------------------------------------------------

create table public.content_concepts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  meeting_id uuid references public.meetings (id) on delete set null,
  week_start date not null,
  title text not null,
  format text not null,
  hook_style text not null,
  angle text not null,
  audience text not null,
  storyline text not null,
  critique text,
  score smallint check (score between 0 and 100),
  selected boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.content_concepts (product_id, week_start);
create index on public.content_concepts (meeting_id);

create table public.videos (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  concept_id uuid references public.content_concepts (id) on delete set null,
  revision_of uuid references public.videos (id) on delete set null,
  revision_no smallint not null default 0,
  revision_request text,
  week_start date not null,
  slot_no smallint not null,
  planned_for timestamptz not null,
  title text not null,
  format text not null,
  hook_style text not null,
  production_status text not null default 'planned'
    check (production_status in ('planned', 'scripting', 'scripted', 'rendering', 'completed', 'failed', 'blocked', 'cancelled')),
  production_error text,
  approval_status text check (approval_status in ('pending', 'approved', 'rejected', 'revision_requested')),
  decided_at timestamptz,
  favourite boolean not null default false,
  downloaded_at timestamptz,
  posted_at timestamptz,
  tiktok_url text,
  storage_path text,
  thumbnail_path text,
  duration_seconds numeric(6, 2),
  width integer,
  height integer,
  size_bytes bigint,
  content_sha256 text unique,
  quality_score smallint check (quality_score between 0 and 100),
  quality_report jsonb,
  production_info jsonb,
  completed_at timestamptz,
  file_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- "Completed" is impossible without a real, measured, stored file.
  constraint completed_means_file_exists check (production_status <> 'completed' or
    (storage_path is not null and thumbnail_path is not null and size_bytes > 0 and duration_seconds > 0
     and content_sha256 is not null and approval_status is not null)),
  constraint decision_needs_video check (approval_status is null or production_status = 'completed')
);
create unique index videos_one_per_slot on public.videos (week_start, slot_no) where revision_of is null and production_status <> 'cancelled';
create index on public.videos (product_id);
create index on public.videos (concept_id);
create index on public.videos (revision_of);
create index on public.videos (approval_status, completed_at desc);
create index on public.videos (planned_for);
alter table public.meetings add constraint meetings_video_fk foreign key (video_id) references public.videos (id) on delete cascade;

create table public.video_scripts (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos (id) on delete cascade,
  version smallint not null,
  hooks text[] not null,
  selected_hook smallint not null,
  scenes jsonb not null,
  full_text text not null,
  captions text[] not null,
  ctas text[] not null,
  hashtags text[] not null,
  audience text not null,
  review jsonb,
  engine text not null,
  model text,
  created_at timestamptz not null default now(),
  unique (video_id, version)
);

-- Results entered by the CEO. Cumulative totals as of recorded_on; NULL means not entered.
create table public.video_performance (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos (id) on delete cascade,
  recorded_on date not null,
  views bigint check (views >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  product_clicks bigint check (product_clicks >= 0),
  orders bigint check (orders >= 0),
  estimated_commission_myr numeric(12, 2) check (estimated_commission_myr >= 0),
  confirmed_commission_myr numeric(12, 2) check (confirmed_commission_myr >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (video_id, recorded_on)
);

create table public.performance_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('learning', 'weekly')),
  period_start date not null,
  metrics jsonb not null,
  narrative text not null,
  recommendations text[] not null default '{}',
  engine text not null,
  created_at timestamptz not null default now(),
  unique (kind, period_start)
);

-- Money, providers, alerts -----------------------------------------------------------------------

-- Every metered call. A row is reserved BEFORE the call and settled after it.
create table public.api_usage (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  operation text not null,
  kind text not null check (kind in ('text', 'image', 'video', 'voice')),
  status text not null default 'reserved' check (status in ('reserved', 'settled', 'released')),
  estimated_myr numeric(12, 6) not null check (estimated_myr >= 0),
  actual_myr numeric(12, 6) check (actual_myr >= 0),
  units jsonb not null default '{}',
  task_id uuid references public.ai_tasks (id) on delete set null,
  video_id uuid references public.videos (id) on delete set null,
  meeting_id uuid references public.meetings (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.api_usage (created_at);
create index on public.api_usage (video_id);
create index on public.api_usage (task_id);
create index on public.api_usage (meeting_id);

create table public.provider_settings (
  id text primary key,
  enabled boolean not null,
  last_tested_at timestamptz,
  last_test_ok boolean,
  last_test_message text,
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  level text not null default 'info' check (level in ('info', 'warning', 'critical')),
  title text not null,
  body text,
  link text,
  dedupe_key text unique,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.notifications (created_at desc) where read_at is null;

do $$ declare t text; begin
  for t in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'updated_at' loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- Row Level Security. The server checks the owner's session and then uses a direct connection. These rules
-- stop the browser-visible API key from reading anything unless the caller is the signed-in owner, and
-- no client can write at all.
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.users u where u.id = (select auth.uid()) and u.role = 'owner');
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy owner_read on public.%I for select to authenticated using ((select public.is_owner()))', t);
  end loop;
end $$;
