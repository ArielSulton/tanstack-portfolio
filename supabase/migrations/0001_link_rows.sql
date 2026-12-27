-- Rows of the /links page. Only the server (secret key) reads or writes them.
create table public.link_rows (
	id uuid primary key default gen_random_uuid(),
	title text not null check (char_length(title) between 1 and 80),
	url text,
	thumbnail text,
	position int not null,
	visible boolean not null default true,
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

alter table public.link_rows enable row level security;
revoke all on public.link_rows from anon, authenticated;

insert into public.link_rows (position, title, url, thumbnail, visible) values
	(0, 'Free Learn & AI Tools', 'https://masalabs.id', '/images/links/masa-labs.svg', true),
	(1, 'Jasa dan Konsultasi', 'https://masalabs.id/build', '/images/links/masa-labs.svg', true),
	(2, 'Ebook Self-Growth', null, 'icon:book-open', true),
	(3, 'Template Excel', '/excel', 'icon:file-text', false),
	(4, 'Portfolio', '/', '/images/projects/avif/jalavahana.avif', true),
	(5, 'LinkedIn', 'https://linkedin.com/in/arielsulton', 'icon:linkedin', true),
	(6, 'Rekomendasi Shopee (affiliate)', null, 'icon:shopping-bag', true);
