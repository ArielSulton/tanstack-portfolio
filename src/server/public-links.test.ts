import { describe, expect, it, vi } from "vitest";
import { fallbackRows } from "../data/links";
import { readEnv } from "./env";
import { memoryLinks, row } from "./fakes";
import { publicRows } from "./public-links";

const full = {
	SUPABASE_URL: "https://x.supabase.co",
	SUPABASE_PUBLISHABLE_KEY: "pk",
	SUPABASE_SERVICE_ROLE_KEY: "service-secret",
	DATABASE_URL: "postgres://u:p@db.example.test:6543/postgres",
	ADMIN_EMAIL: "a@b.co",
	R2_ACCOUNT_ID: "acc",
	R2_ACCESS_KEY_ID: "id",
	R2_SECRET_ACCESS_KEY: "secret",
	R2_BUCKET: "bucket",
};

describe("readEnv", () => {
	const quiet = () => {};

	it("reads both groups", () => {
		const env = readEnv(full, quiet);
		expect(env.supabase).toEqual({
			url: full.SUPABASE_URL,
			publishableKey: "pk",
			serviceRoleKey: "service-secret",
			databaseUrl: full.DATABASE_URL,
			adminEmail: "a@b.co",
		});
		expect(env.r2?.bucket).toBe("bucket");
		expect(
			readEnv({ ...full, ADMIN_EMAIL: " A@B.co " }, quiet).supabase?.adminEmail,
		).toBe("a@b.co");
	});

	it("turns off only the group with a missing variable", () => {
		expect(readEnv({ ...full, ADMIN_EMAIL: " " }, quiet).supabase).toBeNull();
		expect(readEnv({ ...full, ADMIN_EMAIL: " " }, quiet).r2).not.toBeNull();
		expect(readEnv({ ...full, R2_BUCKET: undefined }, quiet).r2).toBeNull();
		expect(
			readEnv({ ...full, R2_BUCKET: undefined }, quiet).supabase,
		).not.toBeNull();
	});

	it("warns about a partial database setup by name, never by value", () => {
		const warn = vi.fn();
		readEnv(
			{ ...full, DATABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: undefined },
			warn,
		);
		expect(warn).toHaveBeenCalledTimes(1);
		const message = String(warn.mock.calls[0]?.[0]);
		expect(message).toContain("SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL");
		expect(message).not.toContain("a@b.co");
	});

	it("is silent when all of it is set, or none", () => {
		const warn = vi.fn();
		readEnv(full, warn);
		readEnv({ R2_BUCKET: "bucket" }, warn);
		expect(warn).not.toHaveBeenCalled();
	});
});

describe("publicRows", () => {
	it("returns the visible rows of the store", async () => {
		const store = memoryLinks([
			row({ id: "1", title: "Shown" }),
			row({ id: "2", title: "Hidden", visible: false }),
		]);
		expect((await publicRows(store)).map((r) => r.title)).toEqual(["Shown"]);
	});

	it("keeps an emptied list empty", async () => {
		expect(await publicRows(memoryLinks([]))).toEqual([]);
	});

	it("falls back without a database or when it fails", async () => {
		expect(await publicRows(null)).toEqual(fallbackRows);
		const broken = {
			...memoryLinks([]),
			list: () => Promise.reject(new Error("down")),
		};
		expect(await publicRows(broken)).toEqual(fallbackRows);
	});
});
