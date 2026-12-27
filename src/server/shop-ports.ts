import type { Order, Product } from "../lib/shop";

/** What the store needs from the outside world. */

export type NewProduct = Omit<Product, "id">;

export interface ProductStore {
	list(): Promise<Product[]>;
	get(id: string): Promise<Product | null>;
	insert(product: NewProduct): Promise<void>;
	/** `false` when there is no product with that id. */
	update(id: string, patch: Partial<NewProduct>): Promise<boolean>;
	remove(id: string): Promise<"removed" | "missing" | "has-orders">;
}

export type NewOrder = Pick<
	Order,
	"productId" | "buyerName" | "buyerEmail" | "buyerMobile" | "amount"
>;

export interface OrderStore {
	insert(order: NewOrder): Promise<Order>;
	get(id: string): Promise<Order | null>;
	findByInvoice(ids: string[]): Promise<Order | null>;
	setInvoice(id: string, invoiceId: string, payLink: string): Promise<void>;
	/** Only from pending or expired; `false` when it was not. */
	markPaid(id: string, at: string): Promise<boolean>;
	/** Only from pending. */
	markExpired(id: string): Promise<boolean>;
	markChecked(id: string, at: string): Promise<void>;
	markEmailSent(id: string, at: string): Promise<void>;
	countSince(email: string, since: string): Promise<number>;
	/** Pending orders, or paid ones not yet emailed; least recently checked first. */
	due(kind: "pending" | "unsent", limit: number): Promise<Order[]>;
	/** Newest first. */
	latest(limit: number): Promise<Order[]>;
}

export interface Payments {
	createInvoice(input: {
		name: string;
		email: string;
		mobile: string;
		description: string;
		amount: number;
		redirectUrl: string;
		expiredAt: string;
	}): Promise<{ id: string; link: string }>;
	getInvoice(id: string): Promise<{ status: string; amount: number | null }>;
}

export interface Mailer {
	send(mail: {
		to: string;
		subject: string;
		html: string;
		text: string;
		idempotencyKey: string;
	}): Promise<void>;
}

export type ShopDeps = {
	products: ProductStore;
	orders: OrderStore;
	payments: Payments;
	mailer: Mailer;
	siteUrl: string;
	orderSecret: string;
	now: () => Date;
};
