import { fulfil } from "./fulfil";
import type { ShopDeps } from "./shop-ports";

/**
 * Mayar's webhook. It carries no signature and its payload shape varies, so it
 * is only a hint: take the ids, find our order, and ask Mayar.
 */
export async function handleWebhook(
	body: unknown,
	deps: ShopDeps,
): Promise<Response> {
	const data = (body as { data?: Record<string, unknown> } | null)?.data;
	const ids = [data?.productId, data?.id, data?.transactionId].filter(
		(id): id is string => typeof id === "string" && id !== "",
	);
	const retry = () => new Response("Coba lagi.", { status: 503 });
	try {
		const order = ids.length ? await deps.orders.findByInvoice(ids) : null;
		if (ids.length && !order) console.warn("webhook: no order for", ids);
		if (order && !(await fulfil(order, deps)).reached) return retry();
	} catch (error) {
		console.error("webhook: failed", error);
		return retry();
	}
	return new Response("OK");
}
