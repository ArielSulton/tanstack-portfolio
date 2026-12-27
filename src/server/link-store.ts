import { createClient } from "@supabase/supabase-js";
import type { LinkRow } from "../lib/links";
import type { SupabaseEnv } from "./env";
import type { LinkStore } from "./ports";
import { check, realtime, timed } from "./supabase-shared";

/** No TanStack imports: the keep-alive Netlify function bundles this file. */

/** The `link_rows` table, with the secret key: the table is closed to everyone else. */
export function createLinkStore(
	env: SupabaseEnv,
	options: { fetch?: typeof fetch } = {},
): LinkStore {
	const client = createClient(env.url, env.secretKey, {
		realtime,
		auth: { persistSession: false, autoRefreshToken: false },
		db: { retry: false },
		global: { fetch: timed(options.fetch) },
	});
	const table = () => client.from("link_rows");
	return {
		async list() {
			const { data, error } = await table()
				.select("id,title,url,thumbnail,visible")
				.order("position")
				.order("created_at");
			check("list", error);
			return (data ?? []) as LinkRow[];
		},
		async insert(row, position) {
			const { error } = await table().insert({ ...row, position });
			check("insert", error);
		},
		async update(id, patch) {
			const { data, error } = await table()
				.update({ ...patch, updated_at: new Date().toISOString() })
				.eq("id", id)
				.select("id");
			check("update", error);
			return Boolean(data?.length);
		},
		async remove(id) {
			const { data, error } = await table().delete().eq("id", id).select("id");
			check("remove", error);
			return Boolean(data?.length);
		},
	};
}
