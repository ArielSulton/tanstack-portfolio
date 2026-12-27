import type { Order, Product } from "../lib/shop";
import type { SupabaseEnv } from "./env";
import type { NewProduct, OrderStore, ProductStore } from "./shop-ports";
import { check, serviceClient } from "./supabase-shared";

/**
 * The `products` and `orders` tables, with the secret key. No TanStack imports:
 * the hourly Netlify function bundles this file.
 */

const PRODUCT_COLUMNS = {
	id: "id",
	kind: "kind",
	title: "title",
	description: "description",
	price: "price",
	thumbnail: "thumbnail",
	fileKey: "file_key",
	fileName: "file_name",
	fileSize: "file_size",
	published: "published",
} as const;

const ORDER_COLUMNS = {
	id: "id",
	productId: "product_id",
	buyerName: "buyer_name",
	buyerEmail: "buyer_email",
	buyerMobile: "buyer_mobile",
	amount: "amount",
	status: "status",
	invoiceId: "mayar_invoice_id",
	payLink: "mayar_link",
	createdAt: "created_at",
	paidAt: "paid_at",
	emailSentAt: "email_sent_at",
	checkedAt: "checked_at",
} as const;

type Columns = Record<string, string>;

const select = (columns: Columns) => Object.values(columns).join(",");

const fromRow = <T>(columns: Columns, row: Record<string, unknown>) =>
	Object.fromEntries(
		Object.entries(columns).map(([field, column]) => [field, row[column]]),
	) as T;

const toRow = (columns: Columns, value: object) =>
	Object.fromEntries(
		Object.entries(value).map(([field, item]) => [columns[field], item]),
	);

/** Ids come from URLs and forms; anything else would be a database error. */
const isUuid = (id: string) =>
	/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

type Options = { fetch?: typeof fetch };

export function createProductStore(
	env: SupabaseEnv,
	options: Options = {},
): ProductStore {
	const client = serviceClient(env, options.fetch);
	const table = () => client.from("products");
	const read = (row: unknown) =>
		fromRow<Product>(PRODUCT_COLUMNS, row as Record<string, unknown>);
	return {
		async list() {
			const { data, error } = await table()
				.select(select(PRODUCT_COLUMNS))
				.order("created_at");
			check("list products", error);
			return (data ?? []).map(read);
		},
		async get(id) {
			if (!isUuid(id)) return null;
			const { data, error } = await table()
				.select(select(PRODUCT_COLUMNS))
				.eq("id", id)
				.limit(1);
			check("get product", error);
			return data?.[0] ? read(data[0]) : null;
		},
		async insert(product: NewProduct) {
			const { error } = await table().insert(toRow(PRODUCT_COLUMNS, product));
			check("insert product", error);
		},
		async update(id, patch) {
			const { data, error } = await table()
				.update({
					...toRow(PRODUCT_COLUMNS, patch),
					updated_at: new Date().toISOString(),
				})
				.eq("id", id)
				.select("id");
			check("update product", error);
			return Boolean(data?.length);
		},
		async remove(id) {
			const { data, error } = await table().delete().eq("id", id).select("id");
			// Foreign key violation: an order points at this product.
			if (error?.code === "23503") return "has-orders";
			check("remove product", error);
			return data?.length ? "removed" : "missing";
		},
	};
}

export function createOrderStore(
	env: SupabaseEnv,
	options: Options = {},
): OrderStore {
	const client = serviceClient(env, options.fetch);
	const table = () => client.from("orders");
	const columns = select(ORDER_COLUMNS);
	const read = (row: unknown) =>
		fromRow<Order>(ORDER_COLUMNS, row as Record<string, unknown>);

	async function set(id: string, patch: Record<string, string>) {
		const { error } = await table().update(patch).eq("id", id);
		check("update order", error);
	}
	async function move(id: string, patch: object, from: string[]) {
		const query = table().update(patch).eq("id", id);
		const { data, error } = await (from.length === 1
			? query.eq("status", from[0] as string)
			: query.in("status", from)
		).select("id");
		check("move order", error);
		return Boolean(data?.length);
	}

	return {
		async insert(order) {
			const { data, error } = await table()
				.insert(toRow(ORDER_COLUMNS, order))
				.select(columns)
				.single();
			check("insert order", error);
			return read(data);
		},
		async get(id) {
			if (!isUuid(id)) return null;
			const { data, error } = await table()
				.select(columns)
				.eq("id", id)
				.limit(1);
			check("get order", error);
			return data?.[0] ? read(data[0]) : null;
		},
		async findByInvoice(ids) {
			const safe = ids.filter((id) => /^[\w-]{1,100}$/.test(id));
			if (!safe.length) return null;
			const { data, error } = await table()
				.select(columns)
				.in("mayar_invoice_id", safe)
				.limit(1);
			check("find order", error);
			return data?.[0] ? read(data[0]) : null;
		},
		setInvoice: (id, invoiceId, payLink) =>
			set(id, { mayar_invoice_id: invoiceId, mayar_link: payLink }),
		markPaid: (id, at) =>
			move(id, { status: "paid", paid_at: at }, ["pending", "expired"]),
		markExpired: (id) => move(id, { status: "expired" }, ["pending"]),
		markChecked: (id, at) => set(id, { checked_at: at }),
		markEmailSent: (id, at) => set(id, { email_sent_at: at }),
		async countSince(email, since) {
			const { count, error } = await table()
				.select("id", { count: "exact", head: true })
				.eq("buyer_email", email)
				.gte("created_at", since);
			check("count orders", error);
			return count ?? 0;
		},
		async due(kind, limit) {
			const query = table().select(columns);
			const { data, error } = await (kind === "pending"
				? query.eq("status", "pending")
				: query.eq("status", "paid").is("email_sent_at", null)
			)
				.order("checked_at", { ascending: true, nullsFirst: true })
				.order("created_at")
				.limit(limit);
			check("due orders", error);
			return (data ?? []).map(read);
		},
		async latest(limit) {
			const { data, error } = await table()
				.select(columns)
				.order("created_at", { ascending: false })
				.limit(limit);
			check("latest orders", error);
			return (data ?? []).map(read);
		},
	};
}
