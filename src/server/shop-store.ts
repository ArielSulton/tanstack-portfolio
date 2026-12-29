import {
	and,
	asc,
	count,
	desc,
	eq,
	gte,
	inArray,
	isNull,
	sql,
} from "drizzle-orm";
import { orders, products } from "../db/schema";
import type { Order, OrderStatus, Product } from "../lib/shop";
import { type Database, DatabaseError, run } from "./database";
import type { OrderStore, ProductStore } from "./shop-ports";

/**
 * The `products` and `orders` tables. No TanStack imports: the hourly Netlify
 * function bundles this file.
 */

const PRODUCT = {
	id: products.id,
	kind: products.kind,
	title: products.title,
	description: products.description,
	price: products.price,
	thumbnail: products.thumbnail,
	fileKey: products.fileKey,
	fileName: products.fileName,
	fileSize: products.fileSize,
	published: products.published,
};

const iso = (time: Date | null) => time?.toISOString() ?? null;

const readOrder = (row: typeof orders.$inferSelect): Order => ({
	...row,
	createdAt: row.createdAt.toISOString(),
	paidAt: iso(row.paidAt),
	emailSentAt: iso(row.emailSentAt),
	checkedAt: iso(row.checkedAt),
});

/** Ids come from URLs and forms; anything else would be a database error. */
const isUuid = (id: string) =>
	/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

/** Foreign key violation; Postgres 18 reports `restrict` with its own code. */
const STILL_REFERENCED = new Set(["23001", "23503"]);

export function createProductStore(db: Database): ProductStore {
	return {
		list: () =>
			run(
				"list products",
				db.select(PRODUCT).from(products).orderBy(asc(products.createdAt)),
			),
		async get(id): Promise<Product | null> {
			if (!isUuid(id)) return null;
			const [row] = await run(
				"get product",
				db.select(PRODUCT).from(products).where(eq(products.id, id)).limit(1),
			);
			return row ?? null;
		},
		async insert(product) {
			await run("insert product", db.insert(products).values(product));
		},
		async update(id, patch) {
			const changed = await run(
				"update product",
				db
					.update(products)
					.set({ ...patch, updatedAt: new Date() })
					.where(eq(products.id, id))
					.returning({ id: products.id }),
			);
			return changed.length > 0;
		},
		async remove(id) {
			try {
				const removed = await run(
					"remove product",
					db
						.delete(products)
						.where(eq(products.id, id))
						.returning({ id: products.id }),
				);
				return removed.length ? "removed" : "missing";
			} catch (error) {
				// An order points at this product.
				if (error instanceof DatabaseError && STILL_REFERENCED.has(error.code))
					return "has-orders";
				throw error;
			}
		},
	};
}

export function createOrderStore(db: Database): OrderStore {
	async function set(id: string, patch: Partial<typeof orders.$inferInsert>) {
		await run(
			"update order",
			db.update(orders).set(patch).where(eq(orders.id, id)),
		);
	}
	async function move(
		id: string,
		patch: Partial<typeof orders.$inferInsert>,
		from: OrderStatus[],
	) {
		const moved = await run(
			"move order",
			db
				.update(orders)
				.set(patch)
				.where(and(eq(orders.id, id), inArray(orders.status, from)))
				.returning({ id: orders.id }),
		);
		return moved.length > 0;
	}

	return {
		async insert(order) {
			const [row] = await run(
				"insert order",
				db.insert(orders).values(order).returning(),
			);
			if (!row) throw new DatabaseError("insert order", "?");
			return readOrder(row);
		},
		async get(id) {
			if (!isUuid(id)) return null;
			const [row] = await run(
				"get order",
				db.select().from(orders).where(eq(orders.id, id)).limit(1),
			);
			return row ? readOrder(row) : null;
		},
		async findByInvoice(ids) {
			const safe = ids.filter((id) => /^[\w-]{1,100}$/.test(id));
			if (!safe.length) return null;
			const [row] = await run(
				"find order",
				db
					.select()
					.from(orders)
					.where(inArray(orders.invoiceId, safe))
					.limit(1),
			);
			return row ? readOrder(row) : null;
		},
		setInvoice: (id, invoiceId, payLink) => set(id, { invoiceId, payLink }),
		markPaid: (id, at) =>
			move(id, { status: "paid", paidAt: new Date(at) }, [
				"pending",
				"expired",
			]),
		markExpired: (id) => move(id, { status: "expired" }, ["pending"]),
		markChecked: (id, at) => set(id, { checkedAt: new Date(at) }),
		markEmailSent: (id, at) => set(id, { emailSentAt: new Date(at) }),
		async countSince(email, since) {
			const [row] = await run(
				"count orders",
				db
					.select({ total: count() })
					.from(orders)
					.where(
						and(
							eq(orders.buyerEmail, email),
							gte(orders.createdAt, new Date(since)),
						),
					),
			);
			return row?.total ?? 0;
		},
		async due(kind, limit) {
			const rows = await run(
				"due orders",
				db
					.select()
					.from(orders)
					.where(
						kind === "pending"
							? eq(orders.status, "pending")
							: and(eq(orders.status, "paid"), isNull(orders.emailSentAt)),
					)
					.orderBy(
						sql`${orders.checkedAt} asc nulls first`,
						asc(orders.createdAt),
					)
					.limit(limit),
			);
			return rows.map(readOrder);
		},
		async latest(limit) {
			const rows = await run(
				"latest orders",
				db.select().from(orders).orderBy(desc(orders.createdAt)).limit(limit),
			);
			return rows.map(readOrder);
		},
	};
}
