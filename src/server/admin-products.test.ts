import { describe, expect, it, vi } from "vitest";
import {
	deleteProduct,
	type ProductInput,
	parseProductInput,
	prepareFileUpload,
	recheckOrder,
	resendEmail,
	saveProduct,
	withOrderLinks,
} from "./admin-products";
import { memoryFiles } from "./fakes";
import { readOrderToken } from "./order-token";
import source from "./shop-admin-fns.ts?raw";
import { FILE, fakeShop, memoryProducts, product } from "./shop-fakes";

vi.spyOn(console, "error").mockImplementation(() => {});

const PDF = "application/pdf";
const NEW_FILE = "files/1b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70.pdf";
const THUMB = "thumbs/1b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70.png";

const input = (patch: Partial<ProductInput> = {}): ProductInput => ({
	id: product().id,
	kind: "ebook",
	title: "Ebook Baru",
	description: "Isi baru",
	price: 59000,
	thumbnail: null,
	file: null,
	published: true,
	...patch,
});

const files = () =>
	memoryFiles({
		[FILE]: { size: 1000, type: PDF },
		[NEW_FILE]: { size: 2000, type: PDF },
		[THUMB]: { size: 10, type: "image/png" },
	});

describe("saveProduct", () => {
	it("updates a product and keeps its file when none is sent", async () => {
		const products = memoryProducts([product()]);
		await saveProduct(input({ title: " Ebook Baru " }), products, files());
		expect(await products.get(product().id)).toMatchObject({
			title: "Ebook Baru",
			price: 59000,
			fileKey: FILE,
			fileName: "ebook.pdf",
		});
	});

	it("adds a draft without a file or a price", async () => {
		const products = memoryProducts([]);
		await saveProduct(
			input({ id: undefined, price: 0, published: false }),
			products,
			null,
		);
		expect((await products.list())[0]).toMatchObject({
			fileKey: null,
			published: false,
		});
	});

	it.each([
		["an empty title", { title: "  " }, /judul/i],
		["a long title", { title: "x".repeat(121) }, /judul/i],
		["a long description", { description: "x".repeat(2001) }, /deskripsi/i],
		["a negative price", { price: -1 }, /harga/i],
		["a fraction of a rupiah", { price: 1.5 }, /harga/i],
		["a huge price", { price: 100_000_001 }, /harga/i],
		["publishing for free", { price: 0 }, /terbit/i],
		["a thumbnail it does not know", { thumbnail: "files/x" }, /thumbnail/i],
	])("refuses %s", async (_name, patch, message) => {
		const products = memoryProducts([product()]);
		await expect(saveProduct(input(patch), products, files())).rejects.toThrow(
			message,
		);
		expect((await products.get(product().id))?.title).toBe("Ebook");
	});

	it("refuses to publish a product without a file", async () => {
		const products = memoryProducts([product({ fileKey: null })]);
		await expect(saveProduct(input(), products, files())).rejects.toThrow(
			/terbit/i,
		);
	});

	it.each([
		["is missing", null],
		["is too big", { size: 104_857_601, type: PDF }],
		["is empty", { size: 0, type: PDF }],
		["is another type", { size: 10, type: "text/html" }],
	])("refuses and removes an upload that %s", async (_name, object) => {
		const store = memoryFiles(object ? { [NEW_FILE]: object } : {});
		await expect(
			saveProduct(
				input({ file: { key: NEW_FILE, name: "a.pdf" } }),
				memoryProducts([product()]),
				store,
			),
		).rejects.toThrow(/file harus/i);
		expect(store.objects.has(NEW_FILE)).toBe(false);
	});

	it("refuses a file key it did not hand out", async () => {
		await expect(
			saveProduct(
				input({ file: { key: THUMB, name: "a.png" } }),
				memoryProducts([product()]),
				files(),
			),
		).rejects.toThrow(/file harus/i);
	});

	it("removes the file and thumbnail it replaces", async () => {
		const old = "thumbs/0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70.png";
		const store = files();
		store.objects.set(old, { size: 10, type: "image/png" });
		const products = memoryProducts([product({ thumbnail: old })]);
		await saveProduct(
			input({ thumbnail: THUMB, file: { key: NEW_FILE, name: "baru.pdf" } }),
			products,
			store,
		);
		expect(await products.get(product().id)).toMatchObject({
			fileKey: NEW_FILE,
			fileName: "baru.pdf",
			fileSize: 2000,
			thumbnail: THUMB,
		});
		expect([...store.objects.keys()].sort()).toEqual([NEW_FILE, THUMB].sort());
	});

	it("says when the product is gone", async () => {
		await expect(
			saveProduct(input({ id: "gone" }), memoryProducts([]), files()),
		).rejects.toThrow("Produk tidak ditemukan.");
	});

	it("rejects data of the wrong shape", () => {
		expect(() => parseProductInput({ ...input(), price: "5" })).toThrow();
		expect(() => parseProductInput({ ...input(), kind: "video" })).toThrow();
		expect(() => parseProductInput(null)).toThrow();
		expect(parseProductInput({ ...input(), fileKey: "x" })).toEqual(input());
	});
});

describe("deleteProduct", () => {
	it("removes a product with its objects", async () => {
		const store = files();
		const products = memoryProducts([product({ thumbnail: THUMB })]);
		await deleteProduct(product().id, products, store);
		expect(await products.list()).toEqual([]);
		expect([...store.objects.keys()]).toEqual([NEW_FILE]);
	});

	it("keeps a product that was ordered, and its file", async () => {
		const store = files();
		const products = memoryProducts([product()], () => [product().id]);
		await expect(deleteProduct(product().id, products, store)).rejects.toThrow(
			/sembunyikan/i,
		);
		expect(store.objects.has(FILE)).toBe(true);
	});

	it("says when the product is gone", async () => {
		await expect(
			deleteProduct("gone", memoryProducts([]), files()),
		).rejects.toThrow("Produk tidak ditemukan.");
	});
});

describe("prepareFileUpload", () => {
	it("signs a new key with the type of the extension", async () => {
		expect(
			await prepareFileUpload(
				{ name: "Planner.XLSX", size: 10 },
				files(),
				() => "id",
			),
		).toEqual({
			key: "files/id.xlsx",
			uploadUrl: "https://upload.test/files/id.xlsx",
			contentType:
				"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		});
	});

	it.each([
		["a.exe", 10],
		["noextension", 10],
		["a.toString", 10],
		["a.pdf", 0],
		["a.pdf", 104_857_601],
	])("refuses %s of %i bytes", async (name, size) => {
		await expect(
			prepareFileUpload({ name, size }, files(), () => "id"),
		).rejects.toThrow(/file harus/i);
	});
});

async function withOrder() {
	const shop = fakeShop();
	const order = await shop.orders.insert({
		productId: product().id,
		buyerName: "Budi",
		buyerEmail: "budi@example.com",
		buyerMobile: "08123456789",
		amount: 49000,
	});
	await shop.orders.setInvoice(order.id, "inv-1", "https://pay.test/1");
	return { ...shop, order };
}

describe("order actions", () => {
	it("rechecks an order with Mayar", async () => {
		const { deps, orders, order, invoice } = await withOrder();
		invoice.status = "paid";
		await recheckOrder(order.id, deps);
		expect((await orders.get(order.id))?.status).toBe("paid");
	});

	it("says when Mayar does not answer or the order is gone", async () => {
		const { deps, order } = await withOrder();
		deps.payments.getInvoice.mockRejectedValueOnce(new Error("429"));
		await expect(recheckOrder(order.id, deps)).rejects.toThrow(/mayar/i);
		await expect(recheckOrder("gone", deps)).rejects.toThrow(/pesanan/i);
	});

	it("resends to paid orders only, with a new key each time", async () => {
		const { deps, orders, order, later } = await withOrder();
		await expect(resendEmail(order.id, deps)).rejects.toThrow(/dibayar/i);
		expect(deps.mailer.send).not.toHaveBeenCalled();

		await orders.markPaid(order.id, deps.now().toISOString());
		await resendEmail(order.id, deps);
		later(1);
		await resendEmail(order.id, deps);
		const keys = deps.mailer.send.mock.calls.map(
			([mail]) => mail.idempotencyKey,
		);
		expect(new Set(keys).size).toBe(2);
		for (const key of keys) expect(key).toMatch(`order-${order.id}-`);
	});

	it("says when the email could not be sent", async () => {
		const { deps, orders, order } = await withOrder();
		await orders.markPaid(order.id, deps.now().toISOString());
		deps.mailer.send.mockRejectedValueOnce(new Error("403"));
		await expect(resendEmail(order.id, deps)).rejects.toThrow(/email gagal/i);
	});
});

describe("order links", () => {
	it("are given for paid orders only, and open the order", async () => {
		const { order } = await withOrder();
		const shop = { siteUrl: "https://site.test", orderSecret: "s".repeat(32) };
		const [paid, waiting] = await withOrderLinks(
			[{ ...order, status: "paid" }, order],
			shop,
		);
		const token = paid?.orderUrl?.replace("https://site.test/order/", "");
		expect(await readOrderToken(token ?? "", shop.orderSecret)).toBe(order.id);
		expect(waiting?.orderUrl).toBeNull();
		expect((await withOrderLinks([order], null))[0]?.orderUrl).toBeNull();
	});
});

describe("shop admin server functions", () => {
	it("all start from a factory that checks the session", () => {
		expect(source.match(/createServerFn\(/g)).toHaveLength(2);
		expect(
			source.match(/\.middleware\(\[\s*adminMiddleware,?\s*\]\)/g),
		).toHaveLength(2);
		const exported = [...source.matchAll(/export const (\w+) = (\w+)/g)];
		expect(exported).toHaveLength(7);
		for (const [, name, factory] of exported)
			expect(["adminQuery", "adminCommand"], name).toContain(factory);
		expect(source).not.toMatch(/export (function|async|default)/);
	});
});
