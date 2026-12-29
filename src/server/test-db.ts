import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { Logger } from "drizzle-orm/logger";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

/**
 * For tests only: an in-memory Postgres with the real migrations in `drizzle/`.
 * Like Supabase, it has the Data API roles and grants them every new table.
 */
export async function createTestDb(logger?: Logger) {
	const client = new PGlite();
	await client.exec(`
		create role anon;
		create role authenticated;
		alter default privileges in schema public grant all on tables to anon, authenticated;
	`);
	const db = drizzle(client, { logger });
	await migrate(db, { migrationsFolder: resolve("drizzle") });
	return { db, client };
}
