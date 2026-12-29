import { afterEach, describe, expect, it, vi } from "vitest";
import { linkStore, orderDeps, shopDeps } from "./runtime";

afterEach(() => vi.unstubAllEnvs());

describe("without Mayar and Resend", () => {
	const stub = () => {
		for (const [name, value] of [
			["SUPABASE_URL", "https://db.example.supabase.co"],
			["SUPABASE_PUBLISHABLE_KEY", "pk"],
			["SUPABASE_SERVICE_ROLE_KEY", "sk"],
			["DATABASE_URL", "postgres://u:p@db.example.test:6543/postgres"],
			["ADMIN_EMAIL", "a@b.co"],
			["SITE_URL", "https://site.test"],
			["ORDER_SECRET", "s".repeat(32)],
			["MAYAR_ENV", ""],
			["MAYAR_API_KEY", ""],
			["RESEND_API_KEY", ""],
			["EMAIL_FROM", ""],
		] as const)
			vi.stubEnv(name, value);
	};

	it("cannot sell, but can still open orders", async () => {
		stub();
		expect(shopDeps()).toBeNull();
		const deps = orderDeps();
		expect(deps?.orderSecret).toBe("s".repeat(32));
		await expect(deps?.payments.getInvoice("inv")).rejects.toThrow();
		await expect(
			deps?.mailer.send({
				to: "a@b.co",
				subject: "s",
				html: "h",
				text: "t",
				idempotencyKey: "k",
			}),
		).rejects.toThrow();
	});

	it("opens nothing without the order secret", () => {
		stub();
		vi.stubEnv("ORDER_SECRET", "");
		expect(orderDeps()).toBeNull();
	});
});

it("has no stores while the setup is partial, and says so once", () => {
	const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
	vi.stubEnv("DATABASE_URL", "postgres://u:p@db.example.test:6543/postgres");
	expect(linkStore()).toBeNull();
	expect(linkStore()).toBeNull();
	expect(warn).toHaveBeenCalledTimes(1);
	warn.mockRestore();
});
