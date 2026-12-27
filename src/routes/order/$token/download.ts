import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/order/$token/download")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				const [{ downloadOrder }, { orderDeps, fileStore }] = await Promise.all(
					[
						import("../../../server/shop-public"),
						import("../../../server/runtime"),
					],
				);
				const deps = orderDeps();
				const files = fileStore();
				if (!deps || !files)
					return new Response("Belum tersedia.", { status: 503 });
				return downloadOrder(params.token, deps, files);
			},
		},
	},
});
