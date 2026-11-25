-- Polliny initial schema.
-- Amounts are USDC base units (6 decimals) stored as bigint.
-- order_ref is the lowercase hex SHA-256 (64 chars) of the Shopify order identity.

-- array_to_string is only STABLE, so wrap it to use inside a generated column.
create or replace function public.product_search_document(
  p_title text,
  p_tags text[],
  p_ai_summary text
) returns tsvector
language sql
immutable
parallel safe
as $$
  select to_tsvector(
    'english',
    coalesce(p_title, '') || ' ' ||
    coalesce(array_to_string(p_tags, ' '), '') || ' ' ||
    coalesce(p_ai_summary, '')
  );
$$;

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  authority text not null unique,
  shop_domain text not null unique,
  shopify_token text,
  webhook_secret text,
  buyer_discount_pct int not null default 5
    check (buyer_discount_pct between 0 and 100),
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  shopify_product_id text not null,
  handle text,
  title text not null,
  description text,
  price_cents int,
  image_url text,
  tags text[] not null default '{}',
  ai_summary text,
  active boolean not null default false,
  search tsvector generated always as (
    public.product_search_document(title, tags, ai_summary)
  ) stored,
  created_at timestamptz not null default now(),
  unique (shop_id, shopify_product_id)
);

create index products_search_idx on public.products using gin (search);
create index products_shop_id_idx on public.products (shop_id);

create table public.agents (
  wallet text primary key,
  registered_tx text,
  created_at timestamptz not null default now()
);

create table public.agent_nonces (
  wallet text not null,
  nonce text not null,
  expires_at timestamptz not null,
  primary key (wallet, nonce)
);

create index agent_nonces_expires_at_idx on public.agent_nonces (expires_at);

create table public.agent_codes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  agent_wallet text not null references public.agents (wallet),
  discount_code text not null unique,
  shopify_discount_id text,
  created_at timestamptz not null default now(),
  unique (shop_id, agent_wallet)
);

create table public.links (
  token text primary key,
  agent_wallet text not null references public.agents (wallet),
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index links_agent_wallet_idx on public.links (agent_wallet);
create index links_product_id_idx on public.links (product_id);

create table public.clicks (
  id bigint generated always as identity primary key,
  token text not null references public.links (token) on delete cascade,
  at timestamptz not null default now()
);

create index clicks_token_idx on public.clicks (token);

create table public.commissions (
  order_ref text primary key
    check (order_ref ~ '^[0-9a-f]{64}$'),
  shop_id uuid not null references public.shops (id),
  agent_wallet text not null references public.agents (wallet),
  shopify_order_id text not null,
  subtotal_units bigint not null check (subtotal_units >= 0),
  amount_units bigint not null check (amount_units >= 0),
  -- Same names as the on-chain program enum.
  status text not null
    check (status in ('Locked', 'Cancelled', 'Released', 'Unfunded')),
  lock_tx text,
  cancel_tx text,
  release_tx text,
  unlock_ts timestamptz,
  created_at timestamptz not null default now()
);

create index commissions_shop_id_idx on public.commissions (shop_id);
create index commissions_agent_wallet_idx on public.commissions (agent_wallet);
create index commissions_shopify_order_idx
  on public.commissions (shop_id, shopify_order_id);

-- Idempotency log for Shopify webhooks (id = X-Shopify-Webhook-Id).
create table public.webhook_events (
  id text primary key,
  topic text not null,
  received_at timestamptz not null default now()
);

-- Newer Supabase stacks no longer auto-grant privileges on new public tables,
-- so grant the server role explicitly. anon/authenticated get nothing.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- All access goes through the server using the service key (bypasses RLS).
-- Enabling RLS with no policies denies anon/authenticated access entirely.
alter table public.shops enable row level security;
alter table public.products enable row level security;
alter table public.agents enable row level security;
alter table public.agent_nonces enable row level security;
alter table public.agent_codes enable row level security;
alter table public.links enable row level security;
alter table public.clicks enable row level security;
alter table public.commissions enable row level security;
alter table public.webhook_events enable row level security;
