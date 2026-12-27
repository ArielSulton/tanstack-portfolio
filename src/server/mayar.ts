import type { MayarEnv } from "./env";
import type { Payments } from "./shop-ports";

/**
 * Mayar Headless API v2. Server only. Nothing here retries: a repeated create
 * could bill a buyer twice, and every caller of get can simply ask again later.
 */

const TIMEOUT_MS = 5000;

export function createPayments(
	env: MayarEnv,
	options: { fetch?: typeof fetch } = {},
): Payments {
	const send = options.fetch ?? fetch;

	async function call(path: string, init: RequestInit = {}) {
		const response = await send(`${env.baseUrl}${path}`, {
			...init,
			headers: {
				Authorization: `Bearer ${env.apiKey}`,
				"Content-Type": "application/json",
			},
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) throw new Error(`Mayar failed (${response.status})`);
		const reply = (await response.json()) as {
			data?: Record<string, unknown>;
		};
		return reply.data ?? {};
	}

	return {
		async createInvoice({ amount, ...input }) {
			const data = await call("/invoices/create", {
				method: "POST",
				body: JSON.stringify({
					...input,
					items: [
						{ quantity: 1, rate: amount, description: input.description },
					],
				}),
			});
			const { id, link } = data;
			// The buyer's browser is sent to this link.
			if (
				typeof id !== "string" ||
				typeof link !== "string" ||
				!link.startsWith("https://")
			)
				throw new Error("Mayar reply has no invoice");
			return { id, link };
		},
		async getInvoice(id) {
			const data = await call(`/invoices/${encodeURIComponent(id)}`);
			return {
				status: typeof data.status === "string" ? data.status : "",
				amount: typeof data.amount === "number" ? data.amount : null,
			};
		},
	};
}
