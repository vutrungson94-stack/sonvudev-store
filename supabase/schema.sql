-- SonVuDev store schema for Supabase/Postgres.
-- Run this once in the Supabase SQL editor after creating a project.
-- The server uses the service role key only on the server; never expose it to the browser.

create table if not exists public.products (
  id text primary key default gen_random_uuid()::text,
  slug text not null unique,
  name text not null,
  short_description text not null default '',
  description text not null default '',
  category text not null default 'Khác',
  platform text not null default 'Windows',
  version text not null default '1.0.0',
  price numeric(12, 2) not null default 0,
  currency text not null default 'VND',
  badge text,
  features jsonb not null default '[]'::jsonb,
  requirements text not null default '',
  status text not null default 'active' check (status in ('draft', 'active', 'archived')),
  file_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key,
  order_number text not null unique,
  access_token_hash text not null,
  customer_email text not null,
  customer_name text not null default '',
  payment_provider text not null default 'bank_transfer',
  provider_order_id text,
  amount numeric(12, 2) not null,
  currency text not null default 'VND',
  items jsonb not null default '[]'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_customer_email_idx on public.orders(customer_email);
create index if not exists orders_provider_order_id_idx on public.orders(provider_order_id);
create index if not exists products_status_idx on public.products(status);

-- Shared lease for work that exactly one origin must do (the order sweeper).
-- An advisory lock is session-scoped and PostgREST can use a different connection
-- per request, so a row with an expiry is used instead. One statement claims or
-- renews it atomically; no unique constraint violation is treated as an error.
create table if not exists public.sweeper_locks (
  name text primary key,
  owner text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create or replace function public.acquire_sweeper_lock(p_name text, p_ttl_seconds integer)
returns boolean
language sql
security definer
set search_path = public
as $$
  with claimed as (
    insert into public.sweeper_locks (name, owner, expires_at, updated_at)
    values (p_name, gen_random_uuid()::text, now() + (p_ttl_seconds || ' seconds')::interval, now())
    on conflict (name) do update
      set owner = excluded.owner,
          expires_at = excluded.expires_at,
          updated_at = now()
      where public.sweeper_locks.expires_at <= now()
    returning true
  )
  select coalesce((select true from claimed), false);
$$;

-- The service role owns the function; anon/authenticated must never claim it.
revoke all on function public.acquire_sweeper_lock(text, integer) from public, anon, authenticated;

-- Opted-in leads from the free tool. Runtime state only: never shipped in the
-- artifact, never readable without the service role key.
create table if not exists public.free_leads (
  email text not null,
  slug text not null,
  lang text not null default 'vi',
  consent boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists free_leads_created_at_idx on public.free_leads(created_at desc);

alter table public.free_leads enable row level security;

-- Nurture sequence state (docs/CHANGE-PLAN-2026-12-07-STRIPE-NURTURE.md):
-- the follow-up runner advances nurture_step only after a successful send,
-- and product_slug persists which free tool the lead actually took
-- (recordFreeLead maps its camelCase field onto this snake_case column).
alter table public.free_leads add column if not exists product_slug text;
alter table public.free_leads add column if not exists nurture_step integer not null default 0;
alter table public.free_leads add column if not exists nurture_updated_at timestamptz not null default now();

-- On-site search demand (docs/CHANGE-PLAN-2026-12-10-SEARCH-DEMAND.md):
-- one row per recorded search event, aggregated later by the report script.
-- Query text only — no IP, no account id; the ingest path drops anything
-- containing '@' or a URL before it lands here.
create table if not exists public.site_search_queries (
  q_norm text not null,
  lang text not null default 'vi',
  results integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists site_search_queries_created_at_idx on public.site_search_queries(created_at desc);
create index if not exists site_search_queries_q_idx on public.site_search_queries(q_norm, lang);

alter table public.site_search_queries enable row level security;

-- These two were sitting inside the create table block above, where Postgres was
-- still reading column definitions and gave up at the word "table". A constraint
-- can only be attached after the table it belongs to has been closed.
-- 'refunded' means the money went back to the buyer. It is kept separate from
-- 'cancelled' because cancelling an unpaid order and giving back a paid one are
-- different events, and the revenue report has to tell them apart.
-- Added only when the definition actually differs.
--
-- It used to be a bare `drop` then `add`, which is correct once and expensive
-- forever after: adding a check constraint re-validates every existing row, so a
-- second run of an unchanged schema re-read the entire order table to confirm
-- something it had confirmed last time. And PostgREST runs these statements one at a
-- time with no transaction around them — src/../scripts/db-migrate.mjs posts them
-- individually — so a re-validation that failed on one historical row would abort
-- after everything above it had already been applied, leaving a half-migrated
-- database with no record of where it stopped.
--
-- Reading the current definition first means an unchanged schema costs one catalog
-- lookup, and a genuinely changed one still replaces the constraint.
do $$
declare
  current_definition text;
begin
  select pg_get_constraintdef(oid) into current_definition
    from pg_constraint
   where conrelid = 'public.orders'::regclass and conname = 'orders_status_check';

  if current_definition is distinct from
     'CHECK ((status = ANY (ARRAY[''pending''::text, ''pending_transfer''::text, ''paid''::text, ''payment_failed''::text, ''cancelled''::text, ''refunded''::text])))' then
    alter table public.orders drop constraint if exists orders_status_check;
    alter table public.orders add constraint orders_status_check check (status in ('pending', 'pending_transfer', 'paid', 'payment_failed', 'cancelled', 'refunded'));
  end if;
end
$$;

-- English copy for the storefront language switch. Kept optional: a product with
-- no *_en value simply falls back to the Vietnamese text, so existing rows and
-- new ones work without a backfill.
alter table public.products add column if not exists short_description_en text not null default '';
alter table public.products add column if not exists description_en text not null default '';
alter table public.products add column if not exists requirements_en text not null default '';
alter table public.products add column if not exists features_en jsonb not null default '[]'::jsonb;
-- How the product should read in a search result. Left blank, the page falls
-- back to the product name, which nobody outside this site is searching for.
alter table public.products add column if not exists seo_title text not null default '';
alter table public.products add column if not exists seo_description text not null default '';
-- The same two fields for the English page. Without them /en/product/:slug served
-- the Vietnamese title and description verbatim: two hreflang pages with identical
-- metadata, which is a duplicate-content signal and puts Vietnamese text in front of
-- an English-language result. Left blank, the English page derives its own wording
-- from the English copy — it never borrows the Vietnamese one.
alter table public.products add column if not exists seo_title_en text not null default '';
alter table public.products add column if not exists seo_description_en text not null default '';
-- The link to a third-party scan of the exact file this product hands over, shown
-- on the product page and nowhere else. Empty by design: a product with no scan
-- yet renders no claim, which is the only honest state for a product nobody has
-- scanned. The page whose job is to assert safety is not the place to guess at it.
alter table public.products add column if not exists virus_scan_url text not null default '';
-- Shared rate-limit state for multi-instance hosts. Optional: when empty the
-- limiter falls back to its in-process memory store.
create table if not exists public.rate_limit_hits (
  key text primary key,
  hits jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- No policies on purpose: the app reaches this table only with the service
-- role (which bypasses RLS) and through the security-definer RPC below, so
-- anon/authenticated get nothing while rate limiting keeps working. Without
-- this line Supabase Advisor flags the table CRITICAL (RLS disabled in public).
alter table public.rate_limit_hits enable row level security;

-- Atomic rate-limit increment (scaling; multi-origin shared rate limiting).
-- One Postgres transaction locks the row, drops hits outside the window,
-- appends now, writes back, and returns the in-window count. Two origins cannot
-- read-modify-write the same key concurrently, so the limit cannot be exceeded
-- by racing requests. The app falls back to non-atomic read-modify-write if
-- this RPC is absent. Owner applies supabase/schema.sql to Supabase.
create or replace function public.rate_limit_touch(p_key text, p_now_ms bigint, p_window_ms integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  existing jsonb;
  kept jsonb;
begin
  select hits into existing from public.rate_limit_hits where key = p_key for update;
  existing := coalesce(existing, '[]'::jsonb);

  select coalesce(jsonb_agg(elem), '[]'::jsonb) into kept
  from jsonb_array_elements(existing) as elem
  where (elem #>> '{}')::numeric > (p_now_ms - p_window_ms);

  kept := kept || to_jsonb(p_now_ms);

  insert into public.rate_limit_hits (key, hits, updated_at)
  values (p_key, kept, now())
  on conflict (key) do update set hits = excluded.hits, updated_at = now();

  return jsonb_array_length(kept);
end;
$$;

revoke all on function public.rate_limit_touch(text, bigint, integer) from public, anon, authenticated;

-- Order lifecycle. An unpaid order stops being payable at expires_at and is
-- cancelled by the background sweep; a proven payment sets paid_at and bumps
-- paid_count, and the release being handed over records delivered_at.
-- paid_count/paid_amount survive the reset back to a fresh order state, so the
-- revenue record is never lost when an order closes.
alter table public.orders add column if not exists expires_at timestamptz;
alter table public.orders add column if not exists cancelled_at timestamptz;
alter table public.orders add column if not exists cancel_reason text;
alter table public.orders add column if not exists delivered_at timestamptz;
alter table public.orders add column if not exists paid_count integer not null default 0;
alter table public.orders add column if not exists paid_amount numeric(12, 2) not null default 0;
-- What actually reached the account, in the provider's currency. For a PayPal
-- order that is USD net of nothing yet, not the VND shelf price, and revenue
-- reporting has to reconcile against a PayPal statement rather than a price tag.
alter table public.orders add column if not exists paid_provider_amount numeric(12, 2) not null default 0;
alter table public.orders add column if not exists paid_provider_currency text;
-- Set once per checkout attempt so a lost response cannot create a duplicate.
alter table public.orders add column if not exists idempotency_key text;

-- And enforced, which is the part that was missing.
--
-- The column carried an index and the application looked the key up before
-- inserting, which is a check-then-act with nothing holding the middle: two
-- requests that arrive together both find nothing, and both insert. On Postgres
-- the duplicate never showed up anywhere — the orders list showed two paid-for
-- orders, the buyer had paid once, and the webhook that arrived second had no way
-- to tell which of the two it belonged to. PostgREST cannot run a transaction,
-- so no amount of care in src/ closes that window; only the database can.
--
-- Before applying this to an existing database, clear any duplicates the old
-- index let through, or the create will fail and the migration stops:
--
--   delete from public.orders a using public.orders b
--    where a.id > b.id
--      and a.idempotency_key is not null
--      and a.idempotency_key = b.idempotency_key;
--
-- Rows with a null key are excluded: every historical row has one, and a unique
-- index still treats repeated nulls as distinct.
create unique index if not exists orders_idempotency_key_uniq on public.orders(idempotency_key) where idempotency_key is not null;
-- The lookup index stays, because the sweep and any report that asks "which order
-- did this attempt become" reads by key far more often than it inserts.
create index if not exists orders_idempotency_key_idx on public.orders(idempotency_key);
-- What went back out. Kept alongside paid_amount rather than subtracted from
-- it, so the gross figure survives and a report can show collected, refunded
-- and net instead of quietly losing the history of a sale.
alter table public.orders add column if not exists refunded_at timestamptz;
alter table public.orders add column if not exists refund_reason text;
alter table public.orders add column if not exists refunded_count integer not null default 0;
alter table public.orders add column if not exists refunded_amount numeric(12, 2) not null default 0;
alter table public.orders add column if not exists refunded_provider_amount numeric(12, 2) not null default 0;
-- One entry per sent message per order, so retries and the webhook/capture race
-- cannot send a buyer two of the same mail.
alter table public.orders add column if not exists notifications jsonb not null default '{}'::jsonb;
-- Customer reviews, kept on the order rather than in a table of their own: the
-- order is the only place the proof of purchase already exists, and the only thing
-- a review is really a claim about. Prose only, no star rating on purpose — Google
-- does not use ratings as a ranking signal, self-collected AggregateRating markup earns
-- no rich result on a normal website, and a paid product with public stars invites
-- the refund-then-review route. What an answer engine quotes is a sentence from a
-- buyer who had the same problem, so the sentence is the record.
alter table public.orders add column if not exists reviews jsonb not null default '[]'::jsonb;

-- The sweep only ever asks for rows it could act on.
create index if not exists orders_open_idx on public.orders(status, expires_at);
-- Reviews are read by the product page, which asks for orders whose file was
-- handed over. Without this the page load scans the whole order history to find a
-- handful of rows, and gets slower every month the shop sells anything.
--
-- On delivered_at rather than status, because delivering an order resets its
-- status to pending on purpose so a second download is possible. A predicate on
-- status would miss exactly the rows the reviews belong to.
create index if not exists orders_delivered_idx on public.orders(delivered_at) where delivered_at is not null;
-- The admin history and the badge poll both order by created_at, and neither
-- index above covers that, so Postgres was sorting the whole table on every
-- request. Descending matters here: the queries only ever read the newest end.
create index if not exists orders_created_at_idx on public.orders(created_at desc);
-- The storefront asks for active products newest first on every page load and
-- on every crawl. One index answers both halves of that instead of filtering and
-- sorting separately.
create index if not exists products_active_idx on public.products(status, created_at desc);

alter table public.products enable row level security;
alter table public.orders enable row level security;

-- Intentionally no public policies. Public product reads can be exposed later
-- with a read-only policy; all writes and order reads stay server-side.

-- Package preview facts shown on the product page (archive name + member
-- list). Written at publish time from the release zip; the page itself never
-- opens the zip in R2, so the preview costs no download traffic.
alter table public.products add column if not exists file_name text;
alter table public.products add column if not exists files jsonb not null default '[]'::jsonb;
