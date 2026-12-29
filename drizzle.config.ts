import { defineConfig } from "drizzle-kit";

/**
 * `bun run db:generate` reads only src/db/schema.ts; `bun run db:migrate`
 * connects with DATABASE_URL, always over TLS. Bun reads .env.local itself.
 * Use the Session pooler or the direct connection (port 5432) to migrate:
 * drizzle-kit uses prepared statements, which the Transaction pooler (6543)
 * does not support.
 */

const offline = process.argv.slice(2).includes("generate");

function databaseUrl(): string {
	const url = process.env.DATABASE_URL?.trim() ?? "";
	if (!url) {
		if (offline) return "";
		throw new Error("DATABASE_URL kosong. Isi di .env.local dulu.");
	}
	if (/[?&]sslmode=/.test(url)) return url;
	return `${url}${url.includes("?") ? "&" : "?"}sslmode=require`;
}

export default defineConfig({
	dialect: "postgresql",
	schema: "./src/db/schema.ts",
	out: "./drizzle",
	dbCredentials: { url: databaseUrl() },
});
