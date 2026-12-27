import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/mayar-webhook")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const [{ handleWebhook }, { shopDeps }] = await Promise.all([
					import("../../server/webhook"),
					import("../../server/runtime"),
				]);
				const deps = shopDeps();
				if (!deps) return new Response("Belum tersedia.", { status: 503 });
				return handleWebhook(await request.json().catch(() => null), deps);
			},
		},
	},
});
