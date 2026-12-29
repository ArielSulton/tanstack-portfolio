// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import keepAlive, { config } from "../../netlify/functions/keep-alive.mts";
import { createTestDb } from "./test-db";

const state = vi.hoisted(() => ({ db: null as unknown, connections: 0 }));
vi.mock("./database", async (original) => ({
	...(await original<typeof import("./database")>()),
	sharedDatabase: () => {
		state.connections++;
		return state.db;
	},
}));

const queries: string[] = [];
let database: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
	database = await createTestDb({ logQuery: (query) => queries.push(query) });
	state.db = database.db;
	// The migrations are logged too.
	queries.length = 0;
}, 30_000);
afterAll(() => database.client.close());

afterEach(() => {
	vi.unstubAllEnvs();
	queries.length = 0;
	state.connections = 0;
});

describe("keep-alive", () => {
	const stub = () => {
		for (const [name, value] of [
			["SUPABASE_URL", "https://db.example.supabase.co"],
			["SUPABASE_PUBLISHABLE_KEY", "pk"],
			["SUPABASE_SERVICE_ROLE_KEY", "sk"],
			["DATABASE_URL", "postgres://u:p@db.example.test:6543/postgres"],
			["ADMIN_EMAIL", "a@b.co"],
		] as const)
			vi.stubEnv(name, value);
	};
	const tables = () => queries.map((query) => /from "(\w+)"/.exec(query)?.[1]);

	it("reads the table once, every hour", async () => {
		stub();
		expect((await keepAlive()).status).toBe(204);
		expect(tables()).toEqual(["link_rows"]);
		expect(config.schedule).toBe("@hourly");
	});

	it("then settles waiting orders when the shop is configured", async () => {
		stub();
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
		expect(tables()).toEqual(["link_rows", "orders", "orders"]);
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

	it("does nothing without a database", async () => {
		expect((await keepAlive()).status).toBe(204);
		expect(state.connections).toBe(0);
	});
});
