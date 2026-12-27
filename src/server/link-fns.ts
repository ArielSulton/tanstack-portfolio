import { createServerFn } from "@tanstack/react-start";

/**
 * Public read of the link rows. Server modules are imported inside the handler
 * so no client or key reaches the browser bundle.
 */
export const getPublicLinksFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const [{ publicRows }, { linkStore }] = await Promise.all([
			import("./public-links"),
			import("./runtime"),
		]);
		return publicRows(linkStore());
	},
);
