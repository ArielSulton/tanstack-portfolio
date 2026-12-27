import type { LinkRow } from "../lib/links";
import { profile } from "./profile";

const row = (
	id: string,
	title: string,
	url: string | null,
	thumbnail: string,
): LinkRow => ({ id, title, url, thumbnail, visible: true });

// Shown when the database is not configured or cannot be reached. The managed
// rows live in Supabase (supabase/migrations/0001_link_rows.sql seeds them).
export const fallbackRows: LinkRow[] = [
	row(
		"learn",
		"Free Learn & AI Tools",
		"https://masalabs.id",
		"/images/links/masa-labs.svg",
	),
	row(
		"build",
		"Jasa dan Konsultasi",
		"https://masalabs.id/build",
		"/images/links/masa-labs.svg",
	),
	row("ebook", "Ebook Self-Growth", null, "icon:book-open"),
	row("portfolio", "Portfolio", "/", "/images/projects/avif/jalavahana.avif"),
	row("linkedin", "LinkedIn", profile.linkedin, "icon:linkedin"),
	row("shopee", "Rekomendasi Shopee (affiliate)", null, "icon:shopping-bag"),
];
