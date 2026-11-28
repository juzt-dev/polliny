-- A top-up's signature and blockhash expiry are recorded before the transfer
-- is sent, so a retry can tell a landed transfer from one that never will.
-- Its own migration so databases that already ran 0004 get the column too.
alter table public.research_registration_drips
  add column if not exists last_valid_block_height bigint;
