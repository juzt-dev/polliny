-- Studies are Public (listed on the market) or Invite-only (reachable by link).
-- Existing studies become Invite-only; new drafts are written as Public by the app.
alter table public.research_campaigns
  add column visibility text not null default 'invite'
  check (visibility in ('public', 'invite'));

create index research_campaigns_market_idx
  on public.research_campaigns (published_at desc)
  where status = 'live' and visibility = 'public';
