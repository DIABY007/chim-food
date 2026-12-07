-- Chim Food V1 Schema & Seed for Supabase
-- Execute this file once in Supabase SQL Editor (Project: osusghecweymzawrjndt)

create extension if not exists pgcrypto;

create sequence if not exists public.chim_order_seq start 101;

create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  tagline text not null default 'Chaud de la broche. Retrait sans attente.',
  phone text not null,
  whatsapp_number text not null,
  maps_url text not null,
  is_open boolean not null default true,
  client_fee_fcfa integer not null default 0 check (client_fee_fcfa >= 0),
  payout_method text not null default 'ORANGE_MONEY' check (payout_method in ('ORANGE_MONEY', 'MOOV_MONEY', 'SANK_MONEY', 'TELECEL_MONEY')),
  payout_phone text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  slug text not null,
  name text not null,
  description text not null,
  price_fcfa integer not null check (price_fcfa >= 200),
  image_url text not null,
  badge text,
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (restaurant_id, slug)
);

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_ids uuid[] not null,
  amount_fcfa integer not null check (amount_fcfa > 0),
  fees_fcfa integer not null default 0,
  dest_number text not null,
  payment_method text not null,
  yengapay_payout_id text,
  status text not null default 'PENDING' check (status in ('PENDING', 'SUCCESS', 'FAILED')),
  error_message text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  order_number text not null,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  pickup_eta text not null,
  items_json jsonb not null,
  notes text,
  subtotal_fcfa integer not null check (subtotal_fcfa > 0),
  fee_fcfa integer not null default 0 check (fee_fcfa >= 0),
  total_fcfa integer not null check (total_fcfa > 0),
  merchant_net_fcfa integer not null check (merchant_net_fcfa >= 0),
  payment_status text not null default 'PENDING' check (payment_status in ('PENDING', 'PAID', 'FAILED')),
  yengapay_intent_id text,
  yengapay_trans_id text,
  yengapay_operator text,
  paid_at timestamptz,
  payout_due_at timestamptz,
  payout_status text not null default 'NONE' check (payout_status in ('NONE', 'SCHEDULED', 'PROCESSING', 'PAID_OUT', 'FAILED')),
  payout_id uuid references public.payouts(id) on delete set null,
  whatsapp_sent_at timestamptz,
  whatsapp_error text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_restaurant_created on public.orders (restaurant_id, created_at desc);
create index if not exists idx_orders_payout_due on public.orders (payment_status, payout_status, payout_due_at);

create table if not exists public.otp_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  phone text not null,
  otp_hash text,
  otp_expires_at timestamptz,
  attempts integer not null default 0,
  session_token_hash text unique,
  session_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_otp_sessions_token on public.otp_sessions (session_token_hash);

-- Helper: generate sequential short order code like #101
create or replace function public.next_chim_order_number()
returns text
language sql
as $$
  select '#' || nextval('public.chim_order_seq')::text;
$$;

-- Helper: atomically claim due orders (30 min after paid_at) for payout processing
create or replace function public.claim_due_orders(p_limit integer default 50)
returns setof public.orders
language sql
as $$
  with due as (
    select id
    from public.orders
    where payment_status = 'PAID'
      and payout_status = 'SCHEDULED'
      and payout_due_at <= now()
    order by payout_due_at asc
    limit p_limit
    for update skip locked
  )
  update public.orders o
  set payout_status = 'PROCESSING'
  from due
  where o.id = due.id
  returning o.*;
$$;

-- Lock down direct public/anon access; grant full access to service_role
alter table public.restaurants enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.payouts enable row level security;
alter table public.otp_sessions enable row level security;

revoke all on table public.restaurants, public.menu_items, public.orders, public.payouts, public.otp_sessions from anon, authenticated;
grant usage on schema public to postgres, service_role;
grant all on table public.restaurants, public.menu_items, public.orders, public.payouts, public.otp_sessions to postgres, service_role;
grant usage, select on sequence public.chim_order_seq to postgres, service_role;
grant execute on function public.next_chim_order_number() to postgres, service_role;
grant execute on function public.claim_due_orders(integer) to postgres, service_role;

drop policy if exists "Service role only" on public.restaurants;
create policy "Service role only" on public.restaurants for all to service_role using (true) with check (true);
drop policy if exists "Service role only" on public.menu_items;
create policy "Service role only" on public.menu_items for all to service_role using (true) with check (true);
drop policy if exists "Service role only" on public.orders;
create policy "Service role only" on public.orders for all to service_role using (true) with check (true);
drop policy if exists "Service role only" on public.payouts;
create policy "Service role only" on public.payouts for all to service_role using (true) with check (true);
drop policy if exists "Service role only" on public.otp_sessions;
create policy "Service role only" on public.otp_sessions for all to service_role using (true) with check (true);

-- Seed initial restaurant: Chim Food (update phone/whatsapp/maps_url with real stand details)
insert into public.restaurants (
  slug,
  name,
  tagline,
  phone,
  whatsapp_number,
  maps_url,
  is_open,
  client_fee_fcfa,
  payout_method,
  payout_phone
)
values (
  'chim-food',
  'Chim Food',
  'Chaud de la broche. Commandez avant de passer.',
  '+22670000000',
  '+22670000000',
  'https://maps.google.com/?q=Bobo-Dioulasso',
  true,
  0,
  'ORANGE_MONEY',
  '+22670000000'
)
on conflict (slug) do nothing;

-- Seed the 3 shawarma sizes for Chim Food
insert into public.menu_items (restaurant_id, slug, name, description, price_fcfa, image_url, badge, is_available, sort_order)
select
  r.id,
  v.slug,
  v.name,
  v.description,
  v.price_fcfa,
  v.image_url,
  v.badge,
  true,
  v.sort_order
from public.restaurants r
cross join (
  values
    ('normal', 'Shawarma Normal', 'Pain grillé, poulet mariné à la broche, crudités fraîches, sauce ail & harissa maison.', 1000, '/images/shawarma-normal.jpg', null, 1),
    ('moyen', 'Shawarma Moyen', 'Double garniture viande & poulet, frites croustillantes intégrées, double sauce signature.', 1500, '/images/shawarma-moyen.jpg', 'Le plus prisé', 2),
    ('special', 'Shawarma Spécial', 'Format XXL double viande, cheddar fondant, frites dorées et piment rôti à part.', 2000, '/images/shawarma-special.jpg', 'XXL Grill', 3)
) as v(slug, name, description, price_fcfa, image_url, badge, sort_order)
where r.slug = 'chim-food'
on conflict (restaurant_id, slug) do nothing;
