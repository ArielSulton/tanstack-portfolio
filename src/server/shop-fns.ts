import { createServerFn } from "@tanstack/react-start";

/** The visitor's server functions. Server modules are imported inside. */

export const getShopFn = createServerFn({ method: "GET" }).handler(async () => {
	const [{ listShop }, { productStore, shopDeps, fileStore }] =
		await Promise.all([import("./shop-public"), import("./runtime")]);
	// A sale needs the file store too, or the buyer could not download.
	const buyable = Boolean(shopDeps() && fileStore());
	return listShop(productStore(), buyable);
});

export const checkoutFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(
		async ({ data }): Promise<{ payLink: string } | { error: string }> => {
			const [{ checkout, parseCheckout, CheckoutError }, runtime] =
				await Promise.all([import("./checkout"), import("./runtime")]);
			const deps = runtime.shopDeps();
			if (!deps || !runtime.fileStore())
				return { error: "Pembelian belum dibuka." };
			try {
				const { payLink } = await checkout(parseCheckout(data), deps);
				return { payLink };
			} catch (error) {
				if (error instanceof CheckoutError) return { error: error.message };
				console.error("checkout: failed", error);
				return { error: "Terjadi kesalahan. Coba lagi." };
			}
		},
	);

export const getOrderFn = createServerFn({ method: "GET" })
	.validator((data: unknown) => (typeof data === "string" ? data : ""))
	.handler(async ({ data }) => {
		const [{ viewOrder }, { orderDeps }] = await Promise.all([
			import("./shop-public"),
			import("./runtime"),
		]);
		const deps = orderDeps();
		return deps ? viewOrder(data, deps) : null;
	});
