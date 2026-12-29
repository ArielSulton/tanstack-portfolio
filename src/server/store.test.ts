import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLinkStore } from "./link-store";
import { createOrderStore, createProductStore } from "./shop-store";
import { createTestDb } from "./test-db";

const MISSING = "0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";

let database: Awaited<ReturnType<typeof createTestDb>>;
let seeded: Awaited<ReturnType<ReturnType<typeof createLinkStore>["list"]>>;
let security: Record<string, unknown>[];

beforeAll(async () => {
	database = await createTestDb();
	seeded = await createLinkStore(database.db).list();
	({ rows: security } = await database.client.query<Record<string, unknown>>(`
		select c.relname as "table", c.relrowsecurity as rls,
			has_table_privilege('anon', c.oid, 'select, insert, update, delete') as anon,
			has_table_privilege('authenticated', c.oid, 'select, insert, update, delete') as authenticated
		from pg_class c
		where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
		order by c.relname
	`));
}, 30_000);
afterAll(() => database.client.close());
beforeEach(() =>
	database.client.exec(
		"delete from orders; delete from products; delete from link_rows",
	),
);

const links = () => createLinkStore(database.db);
const products = () => createProductStore(database.db);
const orders = () => createOrderStore(database.db);

const link = { title: "T", url: null, thumbnail: "icon:mail", visible: true };
const newProduct = {
	kind: "ebook" as const,
	title: "Buku",
	description: "",
	price: 49000,
	thumbnail: null,
	fileKey: "files/x.pdf",
	fileName: "x.pdf",
	fileSize: 5,
	published: true,
};

async function addProduct() {
	await products().insert(newProduct);
	const [product] = await products().list();
	if (!product) throw new Error("no product");
	return product;
}

async function addOrder(productId: string, buyerEmail = "b@x.co") {
	return orders().insert({
		productId,
		buyerName: "B",
		buyerEmail,
		buyerMobile: "081234567890",
		amount: 49000,
	});
}

describe("migrations", () => {
	it("seed the /links rows", () => {
		expect(seeded.map((row) => row.title)).toEqual([
			"Free Learn & AI Tools",
			"Jasa dan Konsultasi",
			"Ebook Self-Growth",
			"Template Excel",
			"Portfolio",
			"LinkedIn",
			"Rekomendasi Shopee (affiliate)",
		]);
		expect(seeded[3]?.visible).toBe(false);
	});

	it("close every table to Supabase's Data API roles", () => {
		expect(security).toEqual(
			["link_rows", "orders", "products"].map((table) => ({
				table,
				rls: true,
				anon: false,
				authenticated: false,
			})),
		);
	});
});

describe("createLinkStore", () => {
	it("lists rows in position order, then oldest first", async () => {
		await links().insert({ ...link, title: "c" }, 2);
		await links().insert({ ...link, title: "a" }, 1);
		await links().insert({ ...link, title: "b" }, 1);
		const rows = await links().list();
		expect(rows.map((row) => row.title)).toEqual(["a", "b", "c"]);
		expect(rows[0]).toEqual({ ...link, title: "a", id: expect.any(String) });
	});

	it("says whether an update or removal matched a row", async () => {
		await links().insert(link, 1);
		const id = (await links().list())[0]?.id ?? "";
		expect(await links().update(MISSING, { title: "x" })).toBe(false);
		expect(await links().update(id, { title: "x" })).toBe(true);
		expect((await links().list())[0]?.title).toBe("x");
		expect(await links().remove(MISSING)).toBe(false);
		expect(await links().remove(id)).toBe(true);
		expect(await links().list()).toEqual([]);
	});

	it("stamps updates", async () => {
		await links().insert(link, 1);
		const id = (await links().list())[0]?.id ?? "";
		await links().update(id, { title: "x" });
		const { rows } = await database.client.query(
			"select updated_at > created_at as stamped from link_rows",
		);
		expect(rows).toEqual([{ stamped: true }]);
	});
});

describe("createProductStore", () => {
	it("returns what was inserted", async () => {
		const product = await addProduct();
		expect(product).toEqual({ ...newProduct, id: expect.any(String) });
		expect(await products().get(product.id)).toEqual(product);
		expect(await products().get(MISSING)).toBeNull();
		expect(await products().get("1; drop")).toBeNull();
	});

	it("updates a matching product", async () => {
		const { id } = await addProduct();
		expect(await products().update(MISSING, { title: "x" })).toBe(false);
		expect(await products().update(id, { fileName: "a.pdf" })).toBe(true);
		expect(await products().get(id)).toMatchObject({
			title: "Buku",
			fileName: "a.pdf",
		});
	});

	it("says why a product was not removed", async () => {
		const { id } = await addProduct();
		await addOrder(id);
		expect(await products().remove(id)).toBe("has-orders");
		expect(await products().remove(MISSING)).toBe("missing");
		await database.client.exec("delete from orders");
		expect(await products().remove(id)).toBe("removed");
	});
});

describe("createOrderStore", () => {
	it("starts an order as pending, with ISO timestamps", async () => {
		const { id: productId } = await addProduct();
		const order = await addOrder(productId);
		expect(order).toEqual({
			id: expect.any(String),
			productId,
			buyerName: "B",
			buyerEmail: "b@x.co",
			buyerMobile: "081234567890",
			amount: 49000,
			status: "pending",
			invoiceId: null,
			payLink: null,
			createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
			paidAt: null,
			emailSentAt: null,
			checkedAt: null,
		});
		expect(await orders().get(order.id)).toEqual(order);
		expect(await orders().get("1; drop")).toBeNull();
	});

	it("finds an order by its invoice, ignoring unsafe ids", async () => {
		const order = await addOrder((await addProduct()).id);
		await orders().setInvoice(order.id, "inv-1", "https://pay.test");
		expect(await orders().findByInvoice(["no", "inv-1"])).toMatchObject({
			id: order.id,
			invoiceId: "inv-1",
			payLink: "https://pay.test",
		});
		expect(await orders().findByInvoice(['a",b', ""])).toBeNull();
		expect(await orders().findByInvoice([])).toBeNull();
	});

	it("moves status only from the allowed states", async () => {
		const order = await addOrder((await addProduct()).id);
		const at = "2026-12-28T00:00:00.000Z";
		expect(await orders().markExpired(order.id)).toBe(true);
		expect(await orders().markExpired(order.id)).toBe(false);
		expect(await orders().markPaid(order.id, at)).toBe(true);
		expect(await orders().markPaid(order.id, at)).toBe(false);
		expect(await orders().markExpired(order.id)).toBe(false);
		await orders().markEmailSent(order.id, at);
		expect(await orders().get(order.id)).toMatchObject({
			status: "paid",
			paidAt: at,
			emailSentAt: at,
		});
	});

	it("counts recent orders of one buyer", async () => {
		const { id } = await addProduct();
		await addOrder(id);
		await addOrder(id);
		await addOrder(id, "other@x.co");
		expect(await orders().countSince("b@x.co", "2000-01-01T00:00:00Z")).toBe(2);
		expect(await orders().countSince("b@x.co", "2999-01-01T00:00:00Z")).toBe(0);
	});

	it("takes due orders least recently checked first", async () => {
		const { id } = await addProduct();
		const later = await addOrder(id);
		const earlier = await addOrder(id);
		const never = await addOrder(id);
		await orders().markChecked(later.id, "2026-12-28T02:00:00Z");
		await orders().markChecked(earlier.id, "2026-12-28T01:00:00Z");
		const due = async (limit: number) =>
			(await orders().due("pending", limit)).map((order) => order.id);
		expect(await due(10)).toEqual([never.id, earlier.id, later.id]);
		expect(await due(1)).toEqual([never.id]);

		await orders().markPaid(never.id, "2026-12-28T03:00:00Z");
		await orders().markPaid(earlier.id, "2026-12-28T03:00:00Z");
		await orders().markEmailSent(earlier.id, "2026-12-28T04:00:00Z");
		expect((await orders().due("unsent", 10)).map((o) => o.id)).toEqual([
			never.id,
		]);
	});

	it("lists the newest first", async () => {
		const { id } = await addProduct();
		await addOrder(id);
		const second = await addOrder(id);
		expect((await orders().latest(1)).map((order) => order.id)).toEqual([
			second.id,
		]);
	});

	it("names the failed operation without the buyer's details", async () => {
		const error = await addOrder(MISSING, "secret@buyer.test").catch(
			(thrown: Error) => thrown,
		);
		expect((error as Error).message).toBe(
			"Database insert order failed (23503)",
		);
		expect((error as Error).cause).toBeUndefined();
	});
});
