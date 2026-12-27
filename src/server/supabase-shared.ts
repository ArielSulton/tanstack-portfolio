import { createClient } from "@supabase/supabase-js";
import type { SupabaseEnv } from "./env";

/** What the Supabase clients need. No TanStack imports: Netlify functions use it. */

const TIMEOUT_MS = 3000;

/** A slow project must not hold a page past Netlify's limit. */
export function timed(send: typeof fetch = fetch): typeof fetch {
	return (input, init) => {
		const limit = AbortSignal.timeout(TIMEOUT_MS);
		const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
		return send(input, { ...init, signal });
	};
}

/**
 * supabase-js builds a Realtime client in its constructor and, without a native
 * WebSocket, throws. The site never uses it.
 */
class NoRealtime {
	constructor() {
		throw new Error("Supabase Realtime is not used by this site");
	}
}
export const realtime = {
	transport: NoRealtime as unknown as typeof WebSocket,
};

export function check(operation: string, error: { code?: string } | null) {
	if (error)
		throw new Error(`Supabase ${operation} failed (${error.code ?? "?"})`);
}

/** Reads and writes past row level security, for the server only. */
export function serviceClient(env: SupabaseEnv, send?: typeof fetch) {
	return createClient(env.url, env.secretKey, {
		realtime,
		auth: { persistSession: false, autoRefreshToken: false },
		db: { retry: false },
		global: { fetch: timed(send) },
	});
}
