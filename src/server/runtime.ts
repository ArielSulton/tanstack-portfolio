import { sharedDatabase } from "./database";
import { readEnv } from "./env";
import { createLinkStore } from "./link-store";
import { createPayments } from "./mayar";
import type { FileStore, LinkStore } from "./ports";
import { createFileStore } from "./r2";
import { createMailer } from "./resend";
import type { OrderStore, ProductStore, ShopDeps } from "./shop-ports";
import { createOrderStore, createProductStore } from "./shop-store";

/** Wires the ports to this deployment's environment. Server only. */

// Read on every request; a partial setup is reported once per instance.
let warned = false;

export const appEnv = () =>
	readEnv(process.env, (message) => {
		if (!warned) console.warn(message);
		warned = true;
	});

const database = () => {
	const { supabase } = appEnv();
	return supabase && sharedDatabase(supabase.databaseUrl);
};

export function linkStore(): LinkStore | null {
	const db = database();
	return db && createLinkStore(db);
}

export function fileStore(): FileStore | null {
	const { r2 } = appEnv();
	return r2 && createFileStore(r2);
}

export function productStore(): ProductStore | null {
	const db = database();
	return db && createProductStore(db);
}

export function orderStore(): OrderStore | null {
	const db = database();
	return db && createOrderStore(db);
}

const unset = (service: string) => async (): Promise<never> => {
	throw new Error(`${service} is not configured`);
};

/**
 * What an existing order needs to be opened and downloaded. Selling may be
 * switched off; those who already paid keep their file. Without Mayar or Resend,
 * those calls fail and `fulfil` leaves the order as it is.
 */
export function orderDeps(): ShopDeps | null {
	const { shop, mayar, email } = appEnv();
	const db = database();
	if (!db || !shop) return null;
	return {
		products: createProductStore(db),
		orders: createOrderStore(db),
		payments: mayar
			? createPayments(mayar)
			: { createInvoice: unset("Mayar"), getInvoice: unset("Mayar") },
		mailer: email ? createMailer(email) : { send: unset("Resend") },
		siteUrl: shop.siteUrl,
		orderSecret: shop.orderSecret,
		now: () => new Date(),
	};
}

/** Everything a sale needs, or `null` while any of it is unconfigured. */
export function shopDeps(): ShopDeps | null {
	const { mayar, email } = appEnv();
	return mayar && email ? orderDeps() : null;
}
