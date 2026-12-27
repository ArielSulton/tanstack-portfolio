// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import keepAlive, { config } from "../../netlify/functions/keep-alive.mts";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

describe("keep-alive", () => {
	const stub = (url: string) => {
		for (const [name, value] of [
			["SUPABASE_URL", url],
			["SUPABASE_PUBLISHABLE_KEY", "pk"],
			["SUPABASE_SECRET_KEY", "sk"],
			["ADMIN_EMAIL", "a@b.co"],
		] as const)
			vi.stubEnv(name, value);
		const fetch = vi.fn(async () => Response.json([]));
		vi.stubGlobal("fetch", fetch);
		return fetch;
	};

	it("reads the table once, every hour", async () => {
		const fetch = stub("https://db.example.supabase.co");
		expect((await keepAlive()).status).toBe(204);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(config.schedule).toBe("@hourly");
	});

	it("then settles waiting orders when the shop is configured", async () => {
		const fetch = stub("https://db.example.supabase.co");
		for (const [name, value] of [
			["SITE_URL", "https://site.test"],
			["ORDER_SECRET", "s".repeat(32)],
			["MAYAR_ENV", "sandbox"],
			["MAYAR_API_KEY", "key"],
			["RESEND_API_KEY", "key"],
			["EMAIL_FROM", "toko@site.test"],
		] as const)
			vi.stubEnv(name, value);
		expect((await keepAlive()).status).toBe(204);
		const urls = fetch.mock.calls.map((call) => String((call as unknown[])[0]));
		expect(urls.map((url) => /rest\/v1\/(\w+)/.exec(url)?.[1])).toEqual([
			"link_rows",
			"orders",
			"orders",
		]);
	});

	it("imports nothing from TanStack Start, which Netlify cannot bundle", () => {
		const seen = new Set<string>();
		const walk = (file: string) => {
			if (seen.has(file)) return;
			seen.add(file);
			const source = readFileSync(file, "utf8");
			for (const [line, type, from] of source.matchAll(
				/^(?:import|export) (type )?[^;]*?from "([^"]+)";/gm,
			)) {
				if (type) continue;
				expect(from, `${file}: ${line}`).not.toMatch(/^@tanstack\//);
				if (!from?.startsWith(".")) continue;
				const base = resolve(dirname(file), from);
				walk(existsSync(base) ? base : `${base}.ts`);
			}
		};
		walk(resolve("netlify/functions/keep-alive.mts"));
	});

	it("does nothing without Supabase", async () => {
		const fetch = stub("");
		expect((await keepAlive()).status).toBe(204);
		expect(fetch).not.toHaveBeenCalled();
	});
});
