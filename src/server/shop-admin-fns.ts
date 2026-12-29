import { createServerFn } from "@tanstack/react-start";
import { adminMiddleware } from "./admin-auth";
import { AdminInputError } from "./admin-links";
import {
	deleteProduct,
	parseProductInput,
	prepareFileUpload,
	recheckOrder,
	resendEmail,
	saveProduct,
	withOrderLinks,
} from "./admin-products";

/**
 * The store's admin server functions. As in admin-fns.ts, start each one from
 * `adminQuery` or `adminCommand`, so none can skip the session and origin
 * checks. Declared here too: the Start compiler reads them in this file.
 */
const adminQuery = createServerFn({ method: "GET" }).middleware([
	adminMiddleware,
]);
const adminCommand = createServerFn({ method: "POST" }).middleware([
	adminMiddleware,
]);

const ORDERS_SHOWN = 100;

async function stores() {
	const { productStore, orderStore, fileStore } = await import("./runtime");
	const products = productStore();
	const orders = orderStore();
	if (!products || !orders)
		throw new AdminInputError("Database belum dikonfigurasi.");
	return { products, orders, files: fileStore() };
}

async function shop() {
	const { shopDeps } = await import("./runtime");
	const deps = shopDeps();
	if (!deps)
		throw new AdminInputError(
			"Toko belum lengkap: periksa SITE_URL, ORDER_SECRET, Mayar, dan Resend.",
		);
	return deps;
}

const fields = (data: unknown) => (data ?? {}) as Record<string, unknown>;
const orderId = (data: { id: string }) => ({ id: String(fields(data).id) });

export const listProductsFn = adminQuery.handler(async () => {
	const { products } = await stores();
	return products.list();
});

export const saveProductFn = adminCommand
	.validator(parseProductInput)
	.handler(async ({ data }) => {
		const { products, files } = await stores();
		await saveProduct(data, products, files);
	});

export const deleteProductFn = adminCommand
	.validator(orderId)
	.handler(async ({ data }) => {
		const { products, files } = await stores();
		await deleteProduct(data.id, products, files);
	});

export const prepareFileUploadFn = adminCommand
	.validator((data: { name: string; size: number }) => ({
		name: String(fields(data).name),
		size: Number(fields(data).size),
	}))
	.handler(async ({ data }) => {
		const { files } = await stores();
		return prepareFileUpload(data, files, () => crypto.randomUUID());
	});

export const listOrdersFn = adminQuery.handler(async () => {
	const { products, orders } = await stores();
	const [list, sold] = await Promise.all([
		orders.latest(ORDERS_SHOWN),
		products.list(),
	]);
	const titles = new Map(sold.map((item) => [item.id, item.title]));
	const { appEnv } = await import("./runtime");
	return withOrderLinks(
		list.map((order) => ({
			...order,
			productTitle: titles.get(order.productId) ?? "Produk dihapus",
		})),
		appEnv().shop,
	);
});

export const recheckOrderFn = adminCommand
	.validator(orderId)
	.handler(async ({ data }) => {
		await recheckOrder(data.id, await shop());
	});

export const resendEmailFn = adminCommand
	.validator(orderId)
	.handler(async ({ data }) => {
		await resendEmail(data.id, await shop());
	});
