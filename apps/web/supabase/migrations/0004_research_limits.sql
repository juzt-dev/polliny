-- A bound conversation keeps its interview slot until its outcome is applied.
-- Before this, an expired lease freed the slot of a call that had already
-- happened, so a late webhook or sync could complete more interviews than the
-- study funds. Only unbound reservations expire now.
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
      and s.status = 'reserved'
      and s.conversation_id is null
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

-- The old function may already have expired bound sessions. Reopen them, oldest
-- first, while their study still has room, so a call that passes can still
-- complete; the rest stay expired because the study's funded slots are taken.
-- Lapsed unbound reservations free their slots first, as the function would.
update public.research_sessions s
  set status = 'expired'
  where s.status = 'reserved'
    and s.conversation_id is null
    and s.expires_at < now();

-- One session per participant: skip participants who already hold a slot (a
-- retry after the expiry) and reopen only a participant's latest bound call.
with taken as (
  select s.campaign_id, count(*) as n
    from public.research_sessions s
    where s.status in ('reserved', 'in_progress', 'completed')
    group by s.campaign_id
), latest as (
  select s.id, s.campaign_id, s.reserved_at,
         row_number() over (partition by s.participant_id order by s.reserved_at desc) as per_participant
    from public.research_sessions s
    where s.status = 'expired'
      and s.conversation_id is not null
      and not exists (
        select 1 from public.research_sessions o
          where o.participant_id = s.participant_id
            and o.status in ('reserved', 'in_progress', 'completed')
      )
), candidates as (
  select l.id, l.campaign_id,
         row_number() over (partition by l.campaign_id order by l.reserved_at) as rn
    from latest l
    where l.per_participant = 1
)
update public.research_sessions s
  set status = 'in_progress'
  from candidates c
  join public.research_campaigns k on k.id = c.campaign_id
  left join taken t on t.campaign_id = c.campaign_id
  where s.id = c.id
    and c.rn <= k.max_participants - coalesce(t.n, 0);

-- One devnet SOL top-up per wallet, ever. Registration creates one account
-- per wallet, so a second top-up is never needed. The signed transfer's
-- signature and blockhash expiry are recorded before it is sent, so a retry
-- can tell a landed transfer from one that never will.
create table public.research_registration_drips (
  wallet text primary key,
  lamports bigint not null check (lamports > 0),
  tx text,
  last_valid_block_height bigint,
  created_at timestamptz not null default now()
);

grant all on public.research_registration_drips to service_role;
grant execute on function public.reserve_research_slot(uuid, uuid, int) to service_role;
alter table public.research_registration_drips enable row level security;
