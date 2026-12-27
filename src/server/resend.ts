import type { EmailEnv } from "./env";
import type { Mailer } from "./shop-ports";

/** Resend over its REST API. Server only. */

const TIMEOUT_MS = 5000;

export function createMailer(
	env: EmailEnv,
	options: { fetch?: typeof fetch } = {},
): Mailer {
	const send = options.fetch ?? fetch;
	return {
		async send({ idempotencyKey, ...mail }) {
			const response = await send("https://api.resend.com/emails", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${env.apiKey}`,
					"Content-Type": "application/json",
					"Idempotency-Key": idempotencyKey,
				},
				body: JSON.stringify({ from: env.from, ...mail }),
				signal: AbortSignal.timeout(TIMEOUT_MS),
			});
			if (!response.ok) throw new Error(`Resend failed (${response.status})`);
		},
	};
}
