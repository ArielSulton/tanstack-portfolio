import { describe, expect, it, vi } from "vitest";
import { memoryFiles } from "./fakes";
import { createLinkStore } from "./link-store";
import { serveMedia } from "./media";
import { createFileStore } from "./r2";

const id = "0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";
const r2 = {
	accountId: "acc",
	accessKeyId: "AKID",
	secretAccessKey: "very-secret",
	bucket: "shop",
};
const supabase = {
	url: "https://db.example.supabase.co",
	publishableKey: "pk",
	secretKey: "sk",
	adminEmail: "a@b.co",
};

describe("serveMedia", () => {
	it("serves an uploaded thumbnail as an immutable image", async () => {
		const files = memoryFiles({
			[`thumbs/${id}.webp`]: { size: 5, type: "text/html" },
		});
		const response = await serveMedia(`thumbs/${id}.webp`, files);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("image/webp");
		expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=31536000, immutable",
		);
		expect(await response.text()).toBe("bytes");
	});

	it("never reads anything that is not a thumbnail key", async () => {
		const files = memoryFiles({ "files/a.pdf": { size: 5, type: "x" } });
		const read = vi.spyOn(files, "read");
		for (const key of [
			"files/a.pdf",
			"thumbs/../files/a.pdf",
			`thumbs/${id}.svg`,
			"thumbs/x.webp",
			"",
		])
			expect((await serveMedia(key, files)).status, key).toBe(404);
		expect(read).not.toHaveBeenCalled();
	});

	it("is 404 for a missing object or without storage", async () => {
		const missing = await serveMedia(`thumbs/${id}.png`, memoryFiles());
		expect(missing.status).toBe(404);
		expect(missing.headers.get("Cache-Control")).toBeNull();
		expect((await serveMedia(`thumbs/${id}.png`, null)).status).toBe(404);
	});
});

describe("createFileStore", () => {
	it("signs a short PUT URL bound to the content type", async () => {
		const url = new URL(
			await createFileStore(r2).uploadUrl(`thumbs/${id}.png`, "image/png"),
		);
		expect(url.host).toBe("acc.r2.cloudflarestorage.com");
		expect(url.pathname).toBe(`/shop/thumbs/${id}.png`);
		expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
		expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
		expect(url.searchParams.get("X-Amz-SignedHeaders")).toContain(
			"content-type",
		);
		expect(url.toString()).not.toContain("very-secret");
	});

	it("reports size and type, and null for a missing object", async () => {
		const found = createFileStore(r2, {
			fetch: async () =>
				new Response(null, {
					headers: { "content-length": "7", "content-type": "image/png" },
				}),
		});
		expect(await found.head("k")).toEqual({ size: 7, type: "image/png" });
		const missing = createFileStore(r2, {
			fetch: async () => new Response(null, { status: 404 }),
		});
		expect(await missing.head("k")).toBeNull();
		await expect(missing.remove("k")).resolves.toBeUndefined();
	});

	it("throws when R2 refuses", async () => {
		const store = createFileStore(r2, {
			fetch: async () => new Response(null, { status: 403 }),
		});
		await expect(store.head("k")).rejects.toThrow("403");
		await expect(store.remove("k")).rejects.toThrow("403");
	});
});

describe("createLinkStore", () => {
	const fake = (body: unknown, status = 200) => {
		const calls: { url: URL; method: string; body: string }[] = [];
		const fetch = (async (input: string | URL, init?: RequestInit) => {
			calls.push({
				url: new URL(String(input)),
				method: init?.method ?? "GET",
				body: String(init?.body ?? ""),
			});
			return Response.json(body, { status });
		}) as typeof globalThis.fetch;
		return { calls, store: createLinkStore(supabase, { fetch }) };
	};

	it("lists rows in position order", async () => {
		const record = {
			id,
			title: "T",
			url: null,
			thumbnail: "icon:mail",
			visible: true,
		};
		const { calls, store } = fake([record]);
		expect(await store.list()).toEqual([record]);
		expect(calls[0]?.url.pathname).toBe("/rest/v1/link_rows");
		expect(calls[0]?.url.searchParams.get("order")).toBe(
			"position.asc,created_at.asc",
		);
	});

	it("says whether an update or removal matched a row", async () => {
		expect(await fake([]).store.update(id, { title: "x" })).toBe(false);
		expect(await fake([{ id }]).store.update(id, { title: "x" })).toBe(true);
		expect(await fake([]).store.remove(id)).toBe(false);
	});

	it("stamps updates and throws on an error, without retrying", async () => {
		const ok = fake([{ id }]);
		await ok.store.update(id, { title: "x" });
		expect(ok.calls[0]?.method).toBe("PATCH");
		expect(JSON.parse(ok.calls[0]?.body ?? "{}").updated_at).toBeTruthy();

		const down = fake({ message: "boom", code: "XX" }, 503);
		await expect(down.store.list()).rejects.toThrow("list");
		expect(down.calls).toHaveLength(1);
		await expect(
			down.store.insert(
				{ title: "x", url: null, thumbnail: null, visible: true },
				1,
			),
		).rejects.toThrow("insert");
	});
});
