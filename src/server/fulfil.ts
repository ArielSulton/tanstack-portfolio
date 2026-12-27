import type { Order } from "../lib/shop";
import { orderEmail } from "./order-email";
import { signOrder } from "./order-token";
import type { ShopDeps } from "./shop-ports";

/**
 * The one step that turns a payment into a download, used by the webhook, the
 * order page, the admin recheck and the hourly job. It asks Mayar; nothing a
 * caller says about the payment is believed.
 */

const DAY = 86_400_000;

export async function sendOrderEmail(
	order: Order,
	deps: ShopDeps,
	idempotencyKey: string,
): Promise<void> {
	const product = await deps.products.get(order.productId);
	const token = await signOrder(order.id, deps.orderSecret);
	await deps.mailer.send({
		to: order.buyerEmail,
		...orderEmail({
			name: order.buyerName,
			title: product?.title ?? "produk digital",
			amount: order.amount,
			url: `${deps.siteUrl}/order/${token}`,
		}),
		idempotencyKey,
	});
	await deps.orders.markEmailSent(order.id, deps.now().toISOString());
}

/** `reached` is false when Mayar did not answer; the order is then untouched. */
export async function fulfil(
	order: Order,
	deps: ShopDeps,
): Promise<{ order: Order; reached: boolean }> {
	let current = order;
	if (current.status !== "paid") {
		let invoice: { status: string; amount: number | null } | null = null;
		if (current.invoiceId) {
			try {
				invoice = await deps.payments.getInvoice(current.invoiceId);
			} catch (error) {
				console.error("order: Mayar did not answer", current.id, error);
				return { order: current, reached: false };
			}
		}
		const age = deps.now().getTime() - Date.parse(current.createdAt);
		if (invoice?.status === "paid") {
			if (invoice.amount !== null && invoice.amount >= current.amount) {
				// Conditional, so of two runs only one moves the order.
				await deps.orders.markPaid(current.id, deps.now().toISOString());
				current = (await deps.orders.get(current.id)) ?? current;
			} else console.error("order: paid amount too low", current.id);
		} else if (
			age > DAY &&
			current.status === "pending" &&
			(await deps.orders.markExpired(current.id))
		) {
			current = { ...current, status: "expired" };
		}
	}
	if (current.status === "paid" && !current.emailSentAt) {
		try {
			// The same key for every automatic attempt: Resend sends it once.
			await sendOrderEmail(current, deps, `order-${current.id}`);
			current = { ...current, emailSentAt: deps.now().toISOString() };
		} catch (error) {
			console.error("order: email failed", current.id, error);
		}
	}
	return { order: current, reached: true };
}

/**
 * The hourly batch. It stops early rather than run past Netlify's 30 s, and
 * marks each order checked first, so a failing one goes to the back.
 */
export async function sweep(
	deps: ShopDeps,
	{ limit = 10, budgetMs = 15_000 } = {},
): Promise<number> {
	const start = Date.now();
	const due = [
		...(await deps.orders.due("pending", limit)),
		...(await deps.orders.due("unsent", limit)),
	];
	let looked = 0;
	for (const order of due) {
		if (Date.now() - start >= budgetMs) break;
		try {
			await deps.orders.markChecked(order.id, deps.now().toISOString());
			await fulfil(order, deps);
		} catch (error) {
			console.error("order: sweep failed", order.id, error);
		}
		looked++;
	}
	return looked;
}
