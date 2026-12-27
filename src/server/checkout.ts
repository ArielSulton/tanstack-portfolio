import { signOrder } from "./order-token";
import type { ShopDeps } from "./shop-ports";

/** A buyer asks for a product: record the order, then get a Mayar invoice. */

const HOUR = 3_600_000;
const ORDERS_PER_HOUR = 5;

/** Its message is shown to the buyer. */
export class CheckoutError extends Error {}

export type CheckoutInput = {
	productId: string;
	name: string;
	email: string;
	mobile: string;
	/** Hidden field; only bots fill it. */
	website: string;
};

export function parseCheckout(data: unknown): CheckoutInput {
	const raw = (data ?? {}) as Record<string, unknown>;
	const text = (value: unknown) =>
		typeof value === "string" ? value.slice(0, 300) : "";
	return {
		productId: text(raw.productId),
		name: text(raw.name),
		email: text(raw.email),
		mobile: text(raw.mobile),
		website: text(raw.website),
	};
}

export async function checkout(
	input: CheckoutInput,
	deps: ShopDeps,
): Promise<{ payLink: string; token: string }> {
	if (input.website) throw new CheckoutError("Pesanan tidak bisa diproses.");
	const name = input.name.trim();
	if (!name || name.length > 80)
		throw new CheckoutError("Nama wajib diisi, maksimal 80 karakter.");
	const email = input.email.trim().toLowerCase();
	if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
		throw new CheckoutError("Email tidak valid.");
	const mobile = input.mobile.replace(/[\s()-]/g, "");
	if (!/^\+?\d{8,15}$/.test(mobile))
		throw new CheckoutError("Nomor HP tidak valid.");

	const product = await deps.products.get(input.productId);
	if (!product?.published || !product.fileKey || product.price <= 0)
		throw new CheckoutError("Produk tidak tersedia.");

	const now = deps.now().getTime();
	const since = new Date(now - HOUR).toISOString();
	if ((await deps.orders.countSince(email, since)) >= ORDERS_PER_HOUR)
		throw new CheckoutError(
			"Terlalu banyak pesanan dengan email ini. Coba lagi satu jam lagi.",
		);

	// The price is fixed here, from the database.
	const order = await deps.orders.insert({
		productId: product.id,
		buyerName: name,
		buyerEmail: email,
		buyerMobile: mobile,
		amount: product.price,
	});
	const token = await signOrder(order.id, deps.orderSecret);
	let invoice: { id: string; link: string };
	try {
		// Never retried: a second call could bill the buyer twice.
		invoice = await deps.payments.createInvoice({
			name,
			email,
			mobile,
			description: product.title,
			amount: product.price,
			redirectUrl: `${deps.siteUrl}/order/${token}`,
			expiredAt: new Date(now + 24 * HOUR).toISOString(),
		});
	} catch (error) {
		console.error("checkout: invoice failed", error);
		await deps.orders.markExpired(order.id);
		throw new CheckoutError(
			"Pembayaran belum bisa dibuat. Tunggu satu menit lalu coba lagi.",
		);
	}
	// Saving is safe to repeat. An invoice no order points at cannot be settled,
	// so its link is not handed out unless it was recorded.
	const save = () => deps.orders.setInvoice(order.id, invoice.id, invoice.link);
	try {
		await save().catch(save);
	} catch (error) {
		console.error("checkout: invoice not saved", order.id, invoice.id, error);
		throw new CheckoutError(
			"Pembayaran belum bisa dibuat. Tunggu satu menit lalu coba lagi.",
		);
	}
	return { payLink: invoice.link, token };
}
