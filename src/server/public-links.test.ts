import { describe, expect, it } from "vitest";
import { fallbackRows } from "../data/links";
import { readEnv } from "./env";
import { memoryLinks, row } from "./fakes";
import { publicRows } from "./public-links";

const full = {
	SUPABASE_URL: "https://x.supabase.co",
	SUPABASE_PUBLISHABLE_KEY: "pk",
	SUPABASE_SECRET_KEY: "sk",
	ADMIN_EMAIL: "a@b.co",
	R2_ACCOUNT_ID: "acc",
	R2_ACCESS_KEY_ID: "id",
	R2_SECRET_ACCESS_KEY: "secret",
	R2_BUCKET: "bucket",
};

describe("readEnv", () => {
	it("reads both groups", () => {
		const env = readEnv(full);
		expect(env.supabase?.adminEmail).toBe("a@b.co");
		expect(env.r2?.bucket).toBe("bucket");
	});

	it("turns off only the group with a missing variable", () => {
		expect(readEnv({ ...full, ADMIN_EMAIL: " " }).supabase).toBeNull();
		expect(readEnv({ ...full, ADMIN_EMAIL: " " }).r2).not.toBeNull();
		expect(readEnv({ ...full, R2_BUCKET: undefined }).r2).toBeNull();
		expect(readEnv({ ...full, R2_BUCKET: undefined }).supabase).not.toBeNull();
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
