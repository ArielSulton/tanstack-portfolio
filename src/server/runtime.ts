import { readEnv } from "./env";
import { createLinkStore } from "./link-store";
import { createPayments } from "./mayar";
import type { FileStore, LinkStore } from "./ports";
import { createFileStore } from "./r2";
import { createMailer } from "./resend";
import type { OrderStore, ProductStore, ShopDeps } from "./shop-ports";
import { createOrderStore, createProductStore } from "./shop-store";

/** Wires the ports to this deployment's environment. Server only. */

export const appEnv = () => readEnv(process.env);

export function linkStore(): LinkStore | null {
	const { supabase } = appEnv();
	return supabase && createLinkStore(supabase);
}

export function fileStore(): FileStore | null {
	const { r2 } = appEnv();
	return r2 && createFileStore(r2);
}

export function productStore(): ProductStore | null {
	const { supabase } = appEnv();
	return supabase && createProductStore(supabase);
}

export function orderStore(): OrderStore | null {
	const { supabase } = appEnv();
	return supabase && createOrderStore(supabase);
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
	const { supabase, shop, mayar, email } = appEnv();
	if (!supabase || !shop) return null;
	return {
		products: createProductStore(supabase),
		orders: createOrderStore(supabase),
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
