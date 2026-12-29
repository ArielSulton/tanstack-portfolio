-- Supabase grants every new table in "public" to its Data API roles. RLS without
-- policies already denies them every row; revoking the grants as well means a
-- policy added by mistake later still gives them nothing. The roles exist only
-- on Supabase (not in a plain Postgres), hence the checks.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "link_rows", "products", "orders" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "link_rows", "products", "orders" FROM authenticated;
  END IF;
END $$;--> statement-breakpoint
INSERT INTO "link_rows" ("position", "title", "url", "thumbnail", "visible") VALUES
	(0, 'Free Learn & AI Tools', 'https://masalabs.id', '/images/links/masa-labs.svg', true),
	(1, 'Jasa dan Konsultasi', 'https://masalabs.id/build', '/images/links/masa-labs.svg', true),
	(2, 'Ebook Self-Growth', null, 'icon:book-open', true),
	(3, 'Template Excel', '/excel', 'icon:file-text', false),
	(4, 'Portfolio', '/', '/images/projects/avif/jalavahana.avif', true),
	(5, 'LinkedIn', 'https://linkedin.com/in/arielsulton', 'icon:linkedin', true),
	(6, 'Rekomendasi Shopee (affiliate)', null, 'icon:shopping-bag', true);
