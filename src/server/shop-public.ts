import type { OrderStatus, Product } from "../lib/shop";
import { fulfil } from "./fulfil";
import { readOrderToken } from "./order-token";
import type { FileStore } from "./ports";
import type { ProductStore, ShopDeps } from "./shop-ports";

/** What a visitor may see and do: the shop, their order, their download. */

export type ShopItem = Pick<
	Product,
	"id" | "title" | "description" | "price" | "thumbnail"
>;

export async function listShop(
	products: ProductStore | null,
	buyable: boolean,
): Promise<{ items: ShopItem[]; buyable: boolean }> {
	if (!products) return { items: [], buyable };
	try {
		const items = (await products.list())
			.filter((item) => item.published && item.kind === "ebook")
			// Picked one by one, so file fields never reach the browser.
			.map(({ id, title, description, price, thumbnail }) => ({
				id,
				title,
				description,
				price,
				thumbnail,
			}));
		return { items, buyable };
	} catch (error) {
		console.error("shop: read failed", error);
		return { items: [], buyable };
	}
}

export type OrderView = {
	status: OrderStatus;
	productTitle: string;
	amount: number;
	/** Only while the order waits for payment. */
	payLink: string | null;
};

/**
 * Mayar allows 50 calls a minute for the whole shop, and waiting buyers reload.
 * Views ask at most this often per order; the webhook is not held back.
 */
const VIEW_GAP_MS = 30_000;

async function orderFor(token: string, deps: ShopDeps) {
	const id = await readOrderToken(token, deps.orderSecret);
	return id ? deps.orders.get(id) : null;
}

export async function viewOrder(
	token: string,
	deps: ShopDeps,
): Promise<OrderView | null> {
	const found = await orderFor(token, deps);
	if (!found) return null;
	let order = found;
	const asked = found.checkedAt ? Date.parse(found.checkedAt) : 0;
	// A paid order costs no Mayar call, only maybe the email still owed.
	if (found.status === "paid" || deps.now().getTime() - asked >= VIEW_GAP_MS) {
		if (found.status !== "paid")
			await deps.orders.markChecked(found.id, deps.now().toISOString());
		order = (await fulfil(found, deps)).order;
	}
	const product = await deps.products.get(order.productId);
	return {
		status: order.status,
		productTitle: product?.title ?? "Produk digital",
		amount: order.amount,
		payLink: order.status === "pending" ? order.payLink : null,
	};
}

export async function downloadOrder(
	token: string,
	deps: ShopDeps,
	files: FileStore,
): Promise<Response> {
	const headers = {
		"Cache-Control": "no-store",
		"Referrer-Policy": "no-referrer",
	};
	const order = await orderFor(token, deps);
	const product =
		order?.status === "paid" ? await deps.products.get(order.productId) : null;
	if (!product?.fileKey)
		return new Response("Tidak ditemukan.", { status: 404, headers });
	const url = await files.downloadUrl(
		product.fileKey,
		product.fileName ?? product.title,
	);
	return new Response(null, {
		status: 302,
		headers: { ...headers, Location: url },
	});
}
