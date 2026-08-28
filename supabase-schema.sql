create table if not exists public.products (
  id text primary key,
  name text not null,
  category text not null,
  description text not null,
  price numeric(12, 2) not null check (price >= 0),
  available boolean not null default true,
  image text,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;

create index if not exists products_created_at_idx on public.products (created_at desc);
