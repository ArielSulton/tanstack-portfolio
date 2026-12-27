import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/media/$")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				const [{ serveMedia }, { fileStore }] = await Promise.all([
					import("../../server/media"),
					import("../../server/runtime"),
				]);
				return serveMedia(params._splat ?? "", fileStore());
			},
		},
	},
});
