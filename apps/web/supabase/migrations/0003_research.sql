-- Research pivot: behavioral snapshots, Claude-proposed studies, wallet-verified
-- participants, voice interview sessions, reward ledger and insights.
-- The affiliate tables (0001, 0002) are untouched.
-- Amounts are USDC base units (6 decimals) stored as bigint.

create table public.research_snapshots (
  id uuid primary key default gen_random_uuid(),
  sponsor_wallet text not null,
  metrics jsonb not null,
  wallets jsonb not null,
  created_at timestamptz not null default now()
);

create index research_snapshots_sponsor_idx on public.research_snapshots (sponsor_wallet);

create table public.research_campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor_wallet text not null,
  snapshot_id uuid references public.research_snapshots (id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'live', 'closed')),
  title text not null,
  objective text not null,
  rationale text not null default '',
  eligibility jsonb not null,
  interview_guide jsonb not null,
  completion jsonb not null,
  reward_units bigint not null check (reward_units > 0),
  max_participants int not null check (max_participants between 1 and 1000),
  fee_bps int not null check (fee_bps between 0 and 10000),
  gross_units_per_reward bigint not null check (gross_units_per_reward >= reward_units),
  -- Raw model output kept for audit; the columns above are the validated copy.
  proposal_raw jsonb,
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create index research_campaigns_sponsor_idx on public.research_campaigns (sponsor_wallet);

-- Short-lived wallet ownership challenges, bound to campaign, wallet, purpose and expiry.
create table public.research_challenges (
  nonce text primary key,
  campaign_id uuid not null references public.research_campaigns (id) on delete cascade,
  wallet text not null,
  purpose text not null,
  message text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

create index research_challenges_expires_idx on public.research_challenges (expires_at);

create table public.research_participants (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.research_campaigns (id) on delete cascade,
  wallet text not null,
  token_hash text not null,
  consent_version text not null,
  consent_at timestamptz not null,
  eligible boolean not null,
  eligibility jsonb not null,
  verified_at timestamptz not null default now(),
  unique (campaign_id, wallet)
);

create table public.research_sessions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.research_campaigns (id) on delete cascade,
  participant_id uuid not null references public.research_participants (id) on delete cascade,
  status text not null default 'reserved'
    check (status in ('reserved', 'in_progress', 'completed', 'rejected', 'expired')),
  reserved_at timestamptz not null default now(),
  expires_at timestamptz not null,
  conversation_id text unique,
  completion jsonb,
  transcript jsonb,
  completed_at timestamptz
);

create index research_sessions_campaign_idx on public.research_sessions (campaign_id, status);
create index research_sessions_participant_idx on public.research_sessions (participant_id);

-- One reward per wallet per campaign, mirrored by the on-chain Commission PDA
-- (seeded by order_ref = sha256("research:{campaign}:{wallet}")).
create table public.research_rewards (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.research_campaigns (id) on delete cascade,
  session_id uuid references public.research_sessions (id) on delete set null,
  wallet text not null,
  order_ref text not null unique check (order_ref ~ '^[0-9a-f]{64}$'),
  amount_units bigint not null,
  gross_units bigint not null,
  status text not null default 'allocating'
    check (status in ('allocating', 'allocated', 'paid', 'failed')),
  lock_tx text,
  release_tx text,
  error text,
  created_at timestamptz not null default now(),
  unique (campaign_id, wallet)
);

-- Idempotency log for ElevenLabs post-call webhooks.
create table public.research_webhook_events (
  id text primary key,
  conversation_id text,
  received_at timestamptz not null default now()
);

create table public.research_insights (
  campaign_id uuid primary key references public.research_campaigns (id) on delete cascade,
  report jsonb not null,
  generated_at timestamptz not null default now()
);

-- Atomically reserve an interview slot. A slot is taken by a reserved or
-- in-progress session that has not expired, or by a completed session.
-- Returns the existing open session for the participant when there is one.
-- Expired reservations free their slot but never touch completed sessions.
create or replace function public.reserve_research_slot(
  p_campaign_id uuid,
  p_participant_id uuid,
  p_ttl_seconds int
) returns table (session_id uuid, expires_at timestamptz, reused boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_max int;
  v_status text;
  v_taken int;
  v_existing record;
begin
  select c.max_participants, c.status into v_max, v_status
    from public.research_campaigns c
    where c.id = p_campaign_id
    for update;
  if v_max is null then
    raise exception 'campaign not found' using errcode = 'P0002';
  end if;
  if v_status <> 'live' then
    raise exception 'campaign is not live' using errcode = 'P0001';
  end if;

  update public.research_sessions s
    set status = 'expired'
    where s.campaign_id = p_campaign_id
      and s.status in ('reserved', 'in_progress')
      and s.expires_at < now();

  select s.id, s.expires_at into v_existing
    from public.research_sessions s
    where s.participant_id = p_participant_id
      and s.status in ('reserved', 'in_progress', 'completed')
    order by s.reserved_at desc
    limit 1;
  if found then
    return query select v_existing.id, v_existing.expires_at, true;
    return;
  end if;

  select count(*) into v_taken
    from public.research_sessions s
    where s.campaign_id = p_campaign_id
      and s.status in ('reserved', 'in_progress', 'completed');
  if v_taken >= v_max then
    raise exception 'no interview slots left' using errcode = 'P0003';
  end if;

  return query
    insert into public.research_sessions (campaign_id, participant_id, expires_at)
    values (p_campaign_id, p_participant_id, now() + make_interval(secs => p_ttl_seconds))
    returning research_sessions.id, research_sessions.expires_at, false;
end;
$$;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter table public.research_snapshots enable row level security;
alter table public.research_campaigns enable row level security;
alter table public.research_challenges enable row level security;
alter table public.research_participants enable row level security;
alter table public.research_sessions enable row level security;
alter table public.research_rewards enable row level security;
alter table public.research_webhook_events enable row level security;
alter table public.research_insights enable row level security;
