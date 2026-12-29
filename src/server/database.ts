import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/**
 * The Postgres connection. Server only, and no TanStack imports: the keep-alive
 * Netlify function bundles this file. Follows masalabs.
 */

export type Database = PgDatabase<PgQueryResultHKT>;

const options = {
	// Supabase's transaction pooler does not keep prepared statements.
	prepare: false,
	max: 3,
	// A database that hangs must fail the request before Netlify's limit.
	connect_timeout: 5,
	idle_timeout: 20,
	connection: { statement_timeout: 5000 },
	// Never plain text, whatever the connection string says.
	ssl: "require",
} as const;

let shared: { url: string; db: Database } | undefined;

/** One pool per function instance. Connects on the first query. */
export function sharedDatabase(url: string): Database {
	if (shared?.url !== url)
		shared = { url, db: drizzle(postgres(url, options)) };
	return shared.db;
}

/**
 * Drizzle's errors carry the query and its parameters, buyers' details
 * included. Only the operation and Postgres's error code leave the store.
 */
export class DatabaseError extends Error {
	readonly code: string;
	constructor(operation: string, code: string) {
		super(`Database ${operation} failed (${code})`);
		this.code = code;
	}
}

export async function run<T>(
	operation: string,
	query: PromiseLike<T>,
): Promise<T> {
	try {
		return await query;
	} catch (error) {
		const thrown = error as { code?: unknown; cause?: { code?: unknown } };
		const code = thrown.cause?.code ?? thrown.code;
		throw new DatabaseError(operation, typeof code === "string" ? code : "?");
	}
}
