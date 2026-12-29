import { describe, expect, it, vi } from "vitest";
import { memoryFiles } from "./fakes";
import { serveMedia } from "./media";
import { createFileStore } from "./r2";

const id = "0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";
const r2 = {
	accountId: "acc",
	accessKeyId: "AKID",
	secretAccessKey: "very-secret",
	bucket: "shop",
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
