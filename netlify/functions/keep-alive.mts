import { linkStore } from "../../src/server/runtime";

/**
 * Netlify scheduled function: one small read an hour, so a free Supabase project
 * is not paused for inactivity. Runs on published deploys only.
 */
export default async () => {
	await linkStore()?.list();
	return new Response(null, { status: 204 });
};

export const config = { schedule: "@hourly" };
