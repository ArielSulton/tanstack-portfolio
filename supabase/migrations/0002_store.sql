-- The store: what is for sale and who bought it.
create table products (
	id uuid primary key default gen_random_uuid(),
	kind text not null check (kind in ('ebook', 'excel')),
	title text not null check (char_length(title) between 1 and 120),
	description text not null default '',
	price integer not null check (price >= 0),
	thumbnail text,
	file_key text,
	file_name text,
	file_size bigint,
	published boolean not null default false,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create table orders (
	id uuid primary key default gen_random_uuid(),
	product_id uuid not null references products (id) on delete restrict,
	buyer_name text not null,
	buyer_email text not null,
	buyer_mobile text not null,
	amount integer not null check (amount > 0),
	status text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
	mayar_invoice_id text unique,
	mayar_link text,
	created_at timestamptz not null default now(),
	paid_at timestamptz,
	email_sent_at timestamptz,
	-- When the status or the email was last looked at, so the hourly job
	-- takes the least recently checked orders first.
	checked_at timestamptz
);

create index orders_buyer on orders (buyer_email, created_at);
create index orders_due on orders (status, checked_at);

-- Only the server, with the secret key, reads or writes these.
alter table products enable row level security;
alter table orders enable row level security;
revoke all on products, orders from anon, authenticated;
