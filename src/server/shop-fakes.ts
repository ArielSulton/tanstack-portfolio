import { vi } from "vitest";
import type { Order, Product } from "../lib/shop";
import type { OrderStore, ProductStore, ShopDeps } from "./shop-ports";

/** In-memory ports for tests. */

export const PRODUCT_ID = "5b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";
export const FILE = "files/0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70.pdf";

export function product(patch: Partial<Product> = {}): Product {
	return {
		id: PRODUCT_ID,
		kind: "ebook",
		title: "Ebook",
		description: "Isi",
		price: 49000,
		thumbnail: null,
		fileKey: FILE,
		fileName: "ebook.pdf",
		fileSize: 1000,
		published: true,
		...patch,
	};
}

export function memoryProducts(
	initial: Product[],
	ordered: () => string[] = () => [],
): ProductStore {
	const items = initial.map((item) => ({ ...item }));
	const find = (id: string) => items.find((item) => item.id === id);
	return {
		list: async () => items.map((item) => ({ ...item })),
		async get(id) {
			const found = find(id);
			return found ? { ...found } : null;
		},
		async insert(item) {
			items.push({ ...item, id: `p-${items.length}` });
		},
		async update(id, patch) {
			const found = find(id);
			if (found) Object.assign(found, patch);
			return Boolean(found);
		},
		async remove(id) {
			if (!find(id)) return "missing";
			if (ordered().includes(id)) return "has-orders";
			items.splice(
				items.findIndex((item) => item.id === id),
				1,
			);
			return "removed";
		},
	};
}

export function memoryOrders(now: () => Date): OrderStore & { all: Order[] } {
	const all: Order[] = [];
	const find = (id: string) => all.find((order) => order.id === id);
	const change = (id: string, patch: Partial<Order>, from?: string[]) => {
		const order = find(id);
		if (!order || (from && !from.includes(order.status))) return false;
		Object.assign(order, patch);
		return true;
	};
	return {
		all,
		async insert(input) {
			const order: Order = {
				...input,
				id: `0000000${all.length}-9a54-4d0e-8f43-2c6a1b9d5e70`,
				status: "pending",
				invoiceId: null,
				payLink: null,
				createdAt: now().toISOString(),
				paidAt: null,
				emailSentAt: null,
				checkedAt: null,
			};
			all.push(order);
			return { ...order };
		},
		async get(id) {
			const order = find(id);
			return order ? { ...order } : null;
		},
		async findByInvoice(ids) {
			const order = all.find((o) => o.invoiceId && ids.includes(o.invoiceId));
			return order ? { ...order } : null;
		},
		async setInvoice(id, invoiceId, payLink) {
			change(id, { invoiceId, payLink });
		},
		markPaid: async (id, at) =>
			change(id, { status: "paid", paidAt: at }, ["pending", "expired"]),
		markExpired: async (id) => change(id, { status: "expired" }, ["pending"]),
		async markChecked(id, at) {
			change(id, { checkedAt: at });
		},
		async markEmailSent(id, at) {
			change(id, { emailSentAt: at });
		},
		countSince: async (email, since) =>
			all.filter((o) => o.buyerEmail === email && o.createdAt >= since).length,
		async due(kind, limit) {
			return all
				.filter((o) =>
					kind === "pending"
						? o.status === "pending"
						: o.status === "paid" && !o.emailSentAt,
				)
				.sort((a, b) => (a.checkedAt ?? "").localeCompare(b.checkedAt ?? ""))
				.slice(0, limit)
				.map((o) => ({ ...o }));
		},
		latest: async (limit) =>
			[...all]
				.reverse()
				.slice(0, limit)
				.map((o) => ({ ...o })),
	};
}

/** A shop with one published product and a clock the test can move. */
export function fakeShop(items: Product[] = [product()]) {
	const clock = { now: new Date("2026-12-28T10:00:00.000Z") };
	const now = () => clock.now;
	const orders = memoryOrders(now);
	const invoice = { status: "unpaid", amount: 49000 as number | null };
	let invoices = 0;
	const deps = {
		products: memoryProducts(items, () => orders.all.map((o) => o.productId)),
		orders,
		payments: {
			createInvoice: vi.fn(async () => ({
				id: `inv-${++invoices}`,
				link: `https://pay.test/${invoices}`,
			})),
			getInvoice: vi.fn(async () => ({ ...invoice })),
		},
		mailer: {
			send: vi.fn(
				async (_mail: Parameters<ShopDeps["mailer"]["send"]>[0]) => {},
			),
		},
		siteUrl: "https://site.test",
		orderSecret: "s".repeat(32),
		now,
	} satisfies ShopDeps;
	return {
		deps,
		orders,
		invoice,
		later: (hours: number) => {
			clock.now = new Date(clock.now.getTime() + hours * 3_600_000);
		},
	};
}
