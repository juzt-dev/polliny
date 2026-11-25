-- Product search for the agent API: full-text relevance (ts_rank) is not
-- expressible through PostgREST, so it lives in a SQL function called via RPC.
-- Commission bps and refund rate live on chain and are filtered by the server.

-- Active products matching `q` (websearch syntax; empty `q` matches all, rank 0),
-- optionally capped at `max_price_cents`, best ts_rank first. `shop_clicks` is
-- the number of clicks on links to any product of the same shop (for the
-- shop-level conversion rate).
create or replace function public.search_products(
  q text,
  max_price_cents int default null,
  lim int default 30
) returns table (
  product_id uuid,
  title text,
  handle text,
  price_cents int,
  image_url text,
  shop_id uuid,
  shop_domain text,
  shop_authority text,
  rank real,
  shop_clicks bigint
)
language sql
stable
set search_path = ''
as $$
  with tsq as (
    select case
      when coalesce(btrim(q), '') = '' then null
      else websearch_to_tsquery('english', q)
    end as query
  ),
  clicks_by_shop as (
    select lp.shop_id, count(*)::bigint as clicks
    from public.clicks c
    join public.links l on l.token = c.token
    join public.products lp on lp.id = l.product_id
    group by lp.shop_id
  )
  select
    p.id,
    p.title,
    p.handle,
    p.price_cents,
    p.image_url,
    s.id,
    s.shop_domain,
    s.authority,
    case when tsq.query is null then 0::real else ts_rank(p.search, tsq.query) end,
    coalesce(cs.clicks, 0)
  from public.products p
  join public.shops s on s.id = p.shop_id
  cross join tsq
  left join clicks_by_shop cs on cs.shop_id = p.shop_id
  where p.active
    and (tsq.query is null or p.search @@ tsq.query)
    and (max_price_cents is null or p.price_cents <= max_price_cents)
  order by 9 desc, p.created_at desc, p.id
  limit greatest(1, least(coalesce(lim, 30), 100));
$$;

-- Functions are executable by PUBLIC by default; only the server may call this.
revoke execute on function public.search_products(text, int, int) from public, anon, authenticated;
grant execute on function public.search_products(text, int, int) to service_role;

-- 0001 granted service_role only on objects that existed then; cover objects
-- created by later migrations too.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
