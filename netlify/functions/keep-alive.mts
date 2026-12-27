import { sweep } from "../../src/server/fulfil";
import { linkStore, shopDeps } from "../../src/server/runtime";

/**
 * Netlify scheduled function, hourly, published deploys only. The read keeps a
 * free Supabase project from being paused. The sweep settles orders whose
 * webhook or email got lost.
 */
export default async () => {
	await linkStore()?.list();
	const shop = shopDeps();
	if (shop) await sweep(shop);
	return new Response(null, { status: 204 });
};

export const config = { schedule: "@hourly" };
