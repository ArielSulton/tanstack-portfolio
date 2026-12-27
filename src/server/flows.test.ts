// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { CheckoutError, checkout, parseCheckout } from "./checkout";
import { fulfil, sweep } from "./fulfil";
import { fakeShop, PRODUCT_ID, product } from "./shop-fakes";

const buyer = {
	productId: PRODUCT_ID,
	name: "Budi",
	email: "Budi@Example.com",
	mobile: "0812-3456-7890",
	website: "",
};

async function ordered(shop = fakeShop()) {
	await checkout(buyer, shop.deps);
	const current = async () => {
		const order = await shop.orders.get(shop.orders.all[0]?.id ?? "");
		if (!order) throw new Error("no order");
		return order;
	};
	const run = async () => fulfil(await current(), shop.deps);
	return { ...shop, current, run };
}

describe("checkout", () => {
	it("takes the price from the product and sends the buyer to Mayar", async () => {
		const shop = fakeShop();
		const result = await checkout(
			parseCheckout({ ...buyer, amount: 1 }),
			shop.deps,
		);
		expect(result.payLink).toBe("https://pay.test/1");
		expect(shop.orders.all[0]).toMatchObject({
			amount: 49000,
			status: "pending",
			buyerEmail: "budi@example.com",
			buyerMobile: "081234567890",
			invoiceId: "inv-1",
		});
		expect(shop.deps.payments.createInvoice).toHaveBeenCalledWith(
			expect.objectContaining({
				amount: 49000,
				redirectUrl: `https://site.test/order/${result.token}`,
				expiredAt: "2026-12-29T10:00:00.000Z",
			}),
		);
	});

	it("refuses bad input with a readable message and makes no invoice", async () => {
		const bad = [
			{ website: "http://spam" },
			{ name: " " },
			{ name: "x".repeat(81) },
			{ email: "budi" },
			{ mobile: "123" },
			{ mobile: "not a number" },
			{ productId: "nope" },
		];
		for (const patch of bad) {
			const shop = fakeShop();
			await expect(
				checkout({ ...buyer, ...patch }, shop.deps),
				JSON.stringify(patch),
			).rejects.toThrow(CheckoutError);
			expect(shop.deps.payments.createInvoice).not.toHaveBeenCalled();
		}
		for (const patch of [
			{ published: false },
			{ fileKey: null },
			{ price: 0 },
		]) {
			const shop = fakeShop([product(patch)]);
			await expect(checkout(buyer, shop.deps)).rejects.toThrow(
				"Produk tidak tersedia.",
			);
		}
	});

	it("allows five orders an hour for one email", async () => {
		const shop = fakeShop();
		for (let i = 0; i < 5; i++) await checkout(buyer, shop.deps);
		await expect(
			checkout({ ...buyer, email: "BUDI@example.COM" }, shop.deps),
		).rejects.toThrow("Terlalu banyak");
		shop.later(1.01);
		await expect(checkout(buyer, shop.deps)).resolves.toBeTruthy();
	});

	it("never retries a failed invoice and closes the order", async () => {
		const shop = fakeShop();
		shop.deps.payments.createInvoice.mockRejectedValue(new Error("429"));
		await expect(checkout(buyer, shop.deps)).rejects.toThrow("satu menit");
		expect(shop.deps.payments.createInvoice).toHaveBeenCalledTimes(1);
		expect(shop.orders.all[0]?.status).toBe("expired");
	});
});

describe("fulfil", () => {
	it("marks a paid order and emails the link once", async () => {
		const shop = await ordered();
		shop.invoice.status = "paid";
		expect((await shop.run()).order.status).toBe("paid");
		await shop.run();
		expect(shop.deps.mailer.send).toHaveBeenCalledTimes(1);
		const mail = shop.deps.mailer.send.mock.calls[0]?.[0];
		expect(mail?.to).toBe("budi@example.com");
		expect(mail?.idempotencyKey).toBe(`order-${shop.orders.all[0]?.id}`);
		expect(mail?.text).toContain("https://site.test/order/");
		expect((await shop.current()).emailSentAt).not.toBeNull();
	});

	it("uses one key when two runs race", async () => {
		const shop = await ordered();
		shop.invoice.status = "paid";
		const order = await shop.current();
		await Promise.all([fulfil(order, shop.deps), fulfil(order, shop.deps)]);
		const keys = shop.deps.mailer.send.mock.calls.map(
			(call) => call[0].idempotencyKey,
		);
		expect(new Set(keys).size).toBe(1);
		expect((await shop.current()).status).toBe("paid");
	});

	it("changes nothing without proof of full payment", async () => {
		for (const patch of [
			{ status: "unpaid", amount: 49000 },
			{ status: "closed", amount: 49000 },
			{ status: "paid", amount: 48999 },
			{ status: "paid", amount: null },
		]) {
			const shop = await ordered();
			Object.assign(shop.invoice, patch);
			expect((await shop.run()).order.status, JSON.stringify(patch)).toBe(
				"pending",
			);
			expect(shop.deps.mailer.send).not.toHaveBeenCalled();
		}
	});

	it("expires an unpaid order after a day, and a late payment still wins", async () => {
		const shop = await ordered();
		shop.later(25);
		expect((await shop.run()).order.status).toBe("expired");
		shop.invoice.status = "paid";
		expect((await shop.run()).order.status).toBe("paid");
		expect(shop.deps.mailer.send).toHaveBeenCalledTimes(1);
	});

	it("touches nothing when Mayar does not answer, however old", async () => {
		const shop = await ordered();
		shop.later(25);
		shop.deps.payments.getInvoice.mockRejectedValue(new Error("timeout"));
		const result = await shop.run();
		expect(result.reached).toBe(false);
		expect((await shop.current()).status).toBe("pending");
	});

	it("retries a failed email on the next run", async () => {
		const shop = await ordered();
		shop.invoice.status = "paid";
		shop.deps.mailer.send.mockRejectedValueOnce(new Error("down"));
		expect((await shop.run()).order.emailSentAt).toBeNull();
		expect((await shop.current()).status).toBe("paid");
		await shop.run();
		expect((await shop.current()).emailSentAt).not.toBeNull();
	});

	it("honours the order after the product changed, and escapes the buyer's name", async () => {
		const shop = fakeShop();
		await checkout(
			{ ...buyer, name: '<script>alert("x")</script>' },
			shop.deps,
		);
		await shop.deps.products.update(PRODUCT_ID, {
			published: false,
			price: 99000,
		});
		shop.invoice.status = "paid";
		const order = await shop.orders.get(shop.orders.all[0]?.id ?? "");
		if (!order) throw new Error("no order");
		expect((await fulfil(order, shop.deps)).order.status).toBe("paid");
		const mail = shop.deps.mailer.send.mock.calls[0]?.[0];
		expect(mail?.html).toContain("&#60;script&#62;");
		expect(mail?.html).not.toContain("<script>");
		expect(mail?.text).toContain("Rp49.000");
		expect(`${mail?.subject}${mail?.html}${mail?.text}`).not.toContain("—");
	});
});

describe("sweep", () => {
	it("checks pending orders, then unsent emails", async () => {
		const shop = await ordered();
		await checkout({ ...buyer, email: "ani@example.com" }, shop.deps);
		const [first, second] = shop.orders.all;
		await shop.orders.markPaid(first?.id ?? "", "2026-12-28T10:00:00.000Z");
		expect(await sweep(shop.deps)).toBe(2);
		expect(shop.deps.payments.getInvoice).toHaveBeenCalledWith("inv-2");
		expect(shop.deps.mailer.send).toHaveBeenCalledTimes(1);
		expect(second?.status).toBe("pending");
	});

	it("moves on past a failing order and rotates the batch", async () => {
		const shop = await ordered();
		await checkout({ ...buyer, email: "ani@example.com" }, shop.deps);
		shop.deps.orders.markPaid = async () => {
			throw new Error("db");
		};
		shop.invoice.status = "paid";
		expect(await sweep(shop.deps, { limit: 1 })).toBe(1);
		shop.later(1);
		await sweep(shop.deps, { limit: 1 });
		expect(
			shop.deps.payments.getInvoice.mock.calls.map((call) => call),
		).toEqual([["inv-1"], ["inv-2"]]);
	});

	it("stops at its time budget", async () => {
		const shop = await ordered();
		expect(await sweep(shop.deps, { budgetMs: 0 })).toBe(0);
	});
});

describe("checkout when saving the invoice id fails", () => {
	const input = {
		productId: PRODUCT_ID,
		name: "Budi",
		email: "budi@example.com",
		mobile: "08123456789",
		website: "",
	};

	it("tries again, because saving twice is safe", async () => {
		const { deps, orders } = fakeShop();
		const save = orders.setInvoice;
		orders.setInvoice = vi.fn(save).mockRejectedValueOnce(new Error("timeout"));
		await checkout(input, deps);
		expect(orders.all[0]?.invoiceId).toBe("inv-1");
		expect(deps.payments.createInvoice).toHaveBeenCalledTimes(1);
	});

	it("gives no pay link it could not record, and logs both ids", async () => {
		const { deps, orders } = fakeShop();
		orders.setInvoice = async () => {
			throw new Error("down");
		};
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		await expect(checkout(input, deps)).rejects.toThrow(/coba lagi/i);
		expect(log.mock.calls.flat()).toEqual(
			expect.arrayContaining([orders.all[0]?.id, "inv-1"]),
		);
		log.mockRestore();
	});
});
