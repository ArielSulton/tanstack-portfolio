import { describe, expect, it, vi } from "vitest";
import { memoryFiles } from "./fakes";
import { signOrder } from "./order-token";
import { FILE, fakeShop, memoryProducts, product } from "./shop-fakes";
import { downloadOrder, listShop, viewOrder } from "./shop-public";
import { handleWebhook } from "./webhook";

vi.spyOn(console, "error").mockImplementation(() => {});

describe("listShop", () => {
	it("lists published ebooks, without anything about their files", async () => {
		const store = memoryProducts([
			product(),
			product({ id: "hidden", published: false }),
			product({ id: "sheet", kind: "excel" }),
		]);
		expect(await listShop(store, true)).toEqual({
			buyable: true,
			items: [
				{
					id: product().id,
					title: "Ebook",
					description: "Isi",
					price: 49000,
					thumbnail: null,
				},
			],
		});
	});

	it("is empty without a store, or when the store fails", async () => {
		expect(await listShop(null, false)).toEqual({
			items: [],
			buyable: false,
		});
		const broken = memoryProducts([]);
		broken.list = async () => {
			throw new Error("down");
		};
		expect((await listShop(broken, true)).items).toEqual([]);
	});
});

/** A shop with one order, made and invoiced. */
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
	const token = await signOrder(order.id, shop.deps.orderSecret);
	const files = memoryFiles();
	const downloadUrl = vi.spyOn(files, "downloadUrl");
	return { ...shop, order, token, files, downloadUrl };
}

describe("viewOrder", () => {
	it("shows a waiting order with its pay link and no buyer details", async () => {
		const { token, deps } = await withOrder();
		expect(await viewOrder(token, deps)).toEqual({
			status: "pending",
			productTitle: "Ebook",
			amount: 49000,
			payLink: "https://pay.test/1",
		});
	});

	it("settles a paid order and drops the pay link", async () => {
		const { token, deps, invoice } = await withOrder();
		invoice.status = "paid";
		expect(await viewOrder(token, deps)).toMatchObject({
			status: "paid",
			payLink: null,
		});
		expect(deps.mailer.send).toHaveBeenCalledTimes(1);
		await viewOrder(token, deps);
		expect(deps.payments.getInvoice).toHaveBeenCalledTimes(1);
	});

	it("asks Mayar at most every 30 seconds however often it is viewed", async () => {
		const { token, deps, later } = await withOrder();
		await viewOrder(token, deps);
		later(10 / 3600);
		expect(await viewOrder(token, deps)).toMatchObject({ status: "pending" });
		expect(deps.payments.getInvoice).toHaveBeenCalledTimes(1);
		later(20 / 3600);
		await viewOrder(token, deps);
		expect(deps.payments.getInvoice).toHaveBeenCalledTimes(2);
	});

	it("still lets the webhook settle right after a view", async () => {
		const { token, deps, invoice } = await withOrder();
		await viewOrder(token, deps);
		invoice.status = "paid";
		await handleWebhook({ data: { id: "inv-1" } }, deps);
		expect(await viewOrder(token, deps)).toMatchObject({ status: "paid" });
	});

	it("gives nothing for a made-up token or an unknown order", async () => {
		const { deps } = await withOrder();
		const unknown = await signOrder(
			"99999999-9a54-4d0e-8f43-2c6a1b9d5e70",
			deps.orderSecret,
		);
		expect(await viewOrder("nonsense", deps)).toBeNull();
		expect(await viewOrder(unknown, deps)).toBeNull();
		expect(deps.payments.getInvoice).not.toHaveBeenCalled();
	});
});

describe("downloadOrder", () => {
	it("refuses a made-up or altered token without signing anything", async () => {
		const { token, deps, files, downloadUrl, orders, order } =
			await withOrder();
		await orders.markPaid(order.id, deps.now().toISOString());
		const other = token.replace(/^0/, "1");
		for (const bad of ["nonsense", other, `${token}x`]) {
			expect((await downloadOrder(bad, deps, files)).status).toBe(404);
		}
		expect(downloadUrl).not.toHaveBeenCalled();
	});

	it("refuses an unpaid order without signing anything", async () => {
		const { token, deps, files, downloadUrl } = await withOrder();
		expect((await downloadOrder(token, deps, files)).status).toBe(404);
		expect(downloadUrl).not.toHaveBeenCalled();
	});

	it("redirects a paid order to the current file, uncached", async () => {
		const { token, deps, files, downloadUrl, orders, order } =
			await withOrder();
		await orders.markPaid(order.id, deps.now().toISOString());
		await deps.products.update(order.productId, { published: false });
		const response = await downloadOrder(token, deps, files);
		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe(
			`https://download.test/${FILE}`,
		);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(downloadUrl).toHaveBeenCalledWith(FILE, "ebook.pdf");
	});
});

describe("handleWebhook", () => {
	it("acknowledges a test or unknown event without asking Mayar", async () => {
		const { deps } = await withOrder();
		for (const body of [
			{ event: "testing" },
			{ event: "payment.received", data: { id: "someone-else" } },
			null,
			"text",
		]) {
			expect((await handleWebhook(body, deps)).status).toBe(200);
		}
		expect(deps.payments.getInvoice).not.toHaveBeenCalled();
	});

	it("finds the order by any id in the payload and fulfils it", async () => {
		const { deps, invoice, orders, order } = await withOrder();
		invoice.status = "paid";
		const response = await handleWebhook(
			{ data: { id: "webhook-id", productId: "inv-1" } },
			deps,
		);
		expect(response.status).toBe(200);
		expect((await orders.get(order.id))?.status).toBe("paid");
		expect(deps.mailer.send).toHaveBeenCalledTimes(1);
	});

	it("believes Mayar, not the body", async () => {
		const { deps, orders, order } = await withOrder();
		await handleWebhook(
			{ data: { id: "inv-1", status: "paid", amount: 49000 } },
			deps,
		);
		expect((await orders.get(order.id))?.status).toBe("pending");
		expect(deps.mailer.send).not.toHaveBeenCalled();
	});

	it("logs an id that matches no order, so a lost invoice can be traced", async () => {
		const { deps } = await withOrder();
		const log = vi.spyOn(console, "warn").mockImplementation(() => {});
		await handleWebhook({ data: { id: "inv-lost" } }, deps);
		expect(log).toHaveBeenCalledWith(expect.any(String), ["inv-lost"]);
		log.mockRestore();
	});

	it("asks to be called again when Mayar or the database is down", async () => {
		const { deps, orders } = await withOrder();
		const body = { data: { id: "inv-1" } };
		deps.payments.getInvoice.mockRejectedValueOnce(new Error("429"));
		expect((await handleWebhook(body, deps)).status).toBe(503);
		orders.findByInvoice = async () => {
			throw new Error("down");
		};
		expect((await handleWebhook(body, deps)).status).toBe(503);
	});
});
