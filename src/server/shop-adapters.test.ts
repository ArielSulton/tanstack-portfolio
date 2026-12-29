// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createPayments } from "./mayar";
import { createFileStore } from "./r2";
import { createMailer } from "./resend";

type Call = { url: URL; method: string; headers: Headers; body: string };
function fake(reply: unknown = {}, init: ResponseInit = {}) {
	const calls: Call[] = [];
	const fetch = (async (input: string | URL, request?: RequestInit) => {
		calls.push({
			url: new URL(String(input)),
			method: request?.method ?? "GET",
			headers: new Headers(request?.headers),
			body: String(request?.body ?? ""),
		});
		return new Response(
			request?.method === "HEAD" ? null : JSON.stringify(reply),
			{ headers: { "content-type": "application/json" }, ...init },
		);
	}) as typeof globalThis.fetch;
	return { calls, fetch };
}

const mayar = { baseUrl: "https://api.mayar.io/hl/v2", apiKey: "mk-secret" };
const input = {
	name: "Budi",
	email: "b@x.co",
	mobile: "081234567890",
	description: "Ebook",
	amount: 49000,
	redirectUrl: "https://site.test/order/t",
	expiredAt: "2026-12-29T00:00:00.000Z",
};

describe("createPayments", () => {
	it("creates one invoice for the amount", async () => {
		const { calls, fetch } = fake({
			data: { id: "inv", link: "https://pay.test/inv" },
		});
		expect(await createPayments(mayar, { fetch }).createInvoice(input)).toEqual(
			{ id: "inv", link: "https://pay.test/inv" },
		);
		expect(calls[0]?.url.href).toBe(
			"https://api.mayar.io/hl/v2/invoices/create",
		);
		expect(calls[0]?.method).toBe("POST");
		expect(calls[0]?.headers.get("Authorization")).toBe("Bearer mk-secret");
		const { amount, ...rest } = input;
		expect(JSON.parse(calls[0]?.body ?? "")).toEqual({
			...rest,
			items: [{ quantity: 1, rate: amount, description: "Ebook" }],
		});
	});

	it("fails on a refusal or a useless reply, without retrying or leaking the key", async () => {
		for (const [reply, status] of [
			[{ messages: "Duplicate request" }, 429],
			[{ data: { id: "inv" } }, 200],
			[{ data: { id: "inv", link: "javascript:alert(1)" } }, 200],
		] as const) {
			const { calls, fetch } = fake(reply, { status });
			const error = await createPayments(mayar, { fetch })
				.createInvoice(input)
				.catch((e: Error) => e);
			expect(error).toBeInstanceOf(Error);
			expect(String(error)).not.toContain("mk-secret");
			expect(calls).toHaveLength(1);
		}
	});

	it("reads status and amount", async () => {
		const ok = fake({ data: { status: "paid", amount: 49000 } });
		expect(
			await createPayments(mayar, { fetch: ok.fetch }).getInvoice("a/b"),
		).toEqual({ status: "paid", amount: 49000 });
		expect(ok.calls[0]?.url.pathname).toBe("/hl/v2/invoices/a%2Fb");
		const bare = fake({ data: { status: "unpaid" } });
		expect(
			await createPayments(mayar, { fetch: bare.fetch }).getInvoice("a"),
		).toEqual({ status: "unpaid", amount: null });
		await expect(
			createPayments(mayar, {
				fetch: fake({}, { status: 500 }).fetch,
			}).getInvoice("a"),
		).rejects.toThrow("500");
	});
});

describe("createMailer", () => {
	const env = { apiKey: "rk", from: "Toko <t@site.test>" };
	const mail = {
		to: "b@x.co",
		subject: "S",
		html: "<p>h</p>",
		text: "h",
		idempotencyKey: "order-1",
	};

	it("sends with the idempotency key, and throws on refusal", async () => {
		const ok = fake({ id: "m" });
		await createMailer(env, { fetch: ok.fetch }).send(mail);
		expect(ok.calls[0]?.url.href).toBe("https://api.resend.com/emails");
		expect(ok.calls[0]?.headers.get("Authorization")).toBe("Bearer rk");
		expect(ok.calls[0]?.headers.get("Idempotency-Key")).toBe("order-1");
		expect(JSON.parse(ok.calls[0]?.body ?? "")).toEqual({
			from: env.from,
			to: "b@x.co",
			subject: "S",
			html: "<p>h</p>",
			text: "h",
		});
		await expect(
			createMailer(env, { fetch: fake({}, { status: 422 }).fetch }).send(mail),
		).rejects.toThrow("422");
	});
});

describe("downloadUrl", () => {
	it("signs a five minute attachment download", async () => {
		const url = new URL(
			await createFileStore({
				accountId: "acc",
				accessKeyId: "AKID",
				secretAccessKey: "very-secret",
				bucket: "shop",
			}).downloadUrl("files/x.pdf", 'Buku "Satu" é.pdf'),
		);
		expect(url.pathname).toBe("/shop/files/x.pdf");
		expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
		expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
		const disposition = url.searchParams.get("response-content-disposition");
		expect(disposition).toBe(
			"attachment; filename=\"Buku _Satu_ _.pdf\"; filename*=UTF-8''Buku%20%22Satu%22%20%C3%A9.pdf",
		);
		expect(url.toString()).not.toContain("very-secret");
	});
});
