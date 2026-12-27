// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { assertAdmin, siteOriginOf } from "./admin-auth";
import source from "./admin-fns.ts?raw";
import {
	AdminInputError,
	deleteLink,
	moveLink,
	parseLinkInput,
	prepareUpload,
	saveLink,
} from "./admin-links";
import { completeLogin, logout, requestLoginLink } from "./auth-flow";
import { memoryFiles, memoryLinks, row } from "./fakes";
import type { AuthPort } from "./ports";

const id = "0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";
const other = "1b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";
const png = { size: 500, type: "image/png" };
const input = {
	title: " New ",
	url: "",
	thumbnail: null,
	visible: true,
};
const titles = async (store: ReturnType<typeof memoryLinks>) =>
	(await store.list()).map((item) => item.title);
const three = () =>
	memoryLinks([
		row({ id: "a", title: "A" }),
		row({ id: "b", title: "B" }),
		row({ id: "c", title: "C" }),
	]);

describe("saveLink", () => {
	it("adds a trimmed row at the end, with an empty URL as a placeholder", async () => {
		const store = three();
		await saveLink(input, store, null);
		const last = (await store.list()).at(-1);
		expect(last).toMatchObject({ title: "New", url: null });
	});

	it("refuses bad titles, URLs and thumbnails with a readable message", async () => {
		const store = three();
		for (const patch of [
			{ title: "  " },
			{ title: "x".repeat(81) },
			{ url: "masalabs.id" },
			{ url: "javascript:alert(1)" },
			{ thumbnail: "https://evil.com/a.png" },
			{ thumbnail: "//evil.com/a.png" },
			{ thumbnail: "icon:nope" },
			{ thumbnail: "thumbs/x.svg" },
		])
			await expect(
				saveLink({ ...input, ...patch }, store, memoryFiles()),
				JSON.stringify(patch),
			).rejects.toThrow(AdminInputError);
		expect(await titles(store)).toEqual(["A", "B", "C"]);
	});

	it("says so when the row was deleted elsewhere", async () => {
		await expect(
			saveLink({ ...input, id: "gone" }, three(), null),
		).rejects.toThrow("Baris tidak ditemukan.");
	});

	it("refuses and removes an upload that is too big or of another type", async () => {
		const key = `thumbs/${id}.png`;
		for (const object of [
			{ size: 3_000_000, type: "image/png" },
			{ size: 500, type: "image/svg+xml" },
			{ size: 500, type: "image/webp" },
		]) {
			const files = memoryFiles({ [key]: object });
			await expect(
				saveLink({ ...input, thumbnail: key }, three(), files),
			).rejects.toThrow("maksimal 1 MB");
			expect(files.objects.has(key)).toBe(false);
		}
		await expect(
			saveLink({ ...input, thumbnail: key }, three(), memoryFiles()),
		).rejects.toThrow(AdminInputError);
	});

	it("removes the old upload when the thumbnail changes, and only then", async () => {
		const old = `thumbs/${id}.png`;
		const next = `thumbs/${other}.png`;
		const store = memoryLinks([row({ id: "a", thumbnail: old })]);
		const files = memoryFiles({ [old]: png, [next]: png });
		await saveLink({ ...input, id: "a", thumbnail: old }, store, files);
		expect(files.objects.has(old)).toBe(true);
		await saveLink({ ...input, id: "a", thumbnail: next }, store, files);
		expect([...files.objects.keys()]).toEqual([next]);
		expect((await store.list())[0]?.thumbnail).toBe(next);
	});
});

describe("parseLinkInput", () => {
	it("accepts the form's shape and refuses anything else", () => {
		expect(parseLinkInput({ ...input, extra: 1 })).toEqual(input);
		for (const bad of [
			null,
			{},
			{ ...input, title: 1 },
			{ ...input, visible: "yes" },
			{ ...input, id: 5 },
		])
			expect(() => parseLinkInput(bad)).toThrow(AdminInputError);
	});
});

describe("deleteLink and moveLink", () => {
	it("removes the row with its upload and keeps new rows last", async () => {
		const key = `thumbs/${id}.png`;
		const store = three();
		await store.update("a", { thumbnail: key });
		const files = memoryFiles({ [key]: png });
		await deleteLink("a", store, files);
		expect(files.objects.size).toBe(0);
		await saveLink(input, store, null);
		expect(await titles(store)).toEqual(["B", "C", "New"]);
		await expect(deleteLink("a", store, files)).rejects.toThrow(
			"Baris tidak ditemukan.",
		);
	});

	it("swaps neighbours and does nothing at the ends", async () => {
		const store = three();
		await moveLink("c", "up", store);
		expect(await titles(store)).toEqual(["A", "C", "B"]);
		await moveLink("a", "down", store);
		expect(await titles(store)).toEqual(["C", "A", "B"]);
		await moveLink("c", "up", store);
		await moveLink("b", "down", store);
		expect(await titles(store)).toEqual(["C", "A", "B"]);
	});
});

describe("prepareUpload", () => {
	it("issues a key for an allowed image only", async () => {
		const files = memoryFiles();
		expect(await prepareUpload(png, files, () => id)).toEqual({
			key: `thumbs/${id}.png`,
			uploadUrl: `https://upload.test/thumbs/${id}.png`,
		});
		for (const file of [
			{ type: "image/svg+xml", size: 10 },
			{ type: "constructor", size: 10 },
			{ type: "image/png", size: 0 },
			{ type: "image/png", size: 1_048_577 },
		])
			await expect(prepareUpload(file, files, () => id)).rejects.toThrow(
				AdminInputError,
			);
		await expect(prepareUpload(png, null, () => id)).rejects.toThrow("R2");
	});
});

function auth(email: string | null): AuthPort {
	return {
		currentUserEmail: vi.fn(async () => email),
		sendLoginLink: vi.fn(async () => {}),
		exchangeCode: vi.fn(async () => {}),
		signOut: vi.fn(async () => {}),
	};
}
const site = "https://site.test";
const adminEmail = "owner@example.com";

describe("assertAdmin", () => {
	const check = (method: string, origin: string | null, email: string | null) =>
		assertAdmin({
			method,
			origin,
			siteOrigin: site,
			auth: auth(email),
			adminEmail,
		});

	it("lets only the admin through, from this site", async () => {
		await expect(check("POST", site, "Owner@Example.com")).resolves.toEqual({
			email: "Owner@Example.com",
		});
		await expect(check("GET", null, adminEmail)).resolves.toBeTruthy();
		await expect(check("POST", null, adminEmail)).rejects.toMatchObject({
			status: 403,
		});
		await expect(
			check("POST", "https://evil.test", adminEmail),
		).rejects.toMatchObject({ status: 403 });
		await expect(check("GET", null, null)).rejects.toMatchObject({
			status: 401,
		});
		await expect(check("GET", null, "x@y.co")).rejects.toMatchObject({
			status: 403,
		});
	});

	it("has no site origin when the Host header names another host", () => {
		const request = (host: string) =>
			new Request(`${site}/x`, { headers: { host } });
		expect(siteOriginOf(request("site.test"))).toBe(site);
		expect(siteOriginOf(request("evil.test"))).toBeNull();
	});
});

describe("login flow", () => {
	const send = async (email: string, origin: string | null = site) => {
		const real = auth(null);
		const decoy = auth(null);
		const wait = vi.fn(async () => {});
		const reply = await requestLoginLink(email, {
			adminEmail,
			auth: real,
			decoy,
			origin,
			siteOrigin: site,
			wait,
		});
		return { reply, real, decoy, wait };
	};

	it("sends the link for the admin address only, to the configured address", async () => {
		const mine = await send(" OWNER@example.com ");
		expect(mine.real.sendLoginLink).toHaveBeenCalledWith(
			adminEmail,
			`${site}/admin/callback`,
		);
		expect(mine.decoy.sendLoginLink).not.toHaveBeenCalled();
		for (const attempt of [
			await send("x@y.co"),
			await send(adminEmail, "https://evil.test"),
		]) {
			expect(attempt.real.sendLoginLink).not.toHaveBeenCalled();
			expect(attempt.decoy.sendLoginLink).toHaveBeenCalled();
			expect(attempt.reply).toEqual(mine.reply);
		}
		expect(mine.reply).toEqual({ ok: true });
		expect(mine.wait).toHaveBeenCalled();
	});

	it("keeps a session only for the admin", async () => {
		const mine = auth(adminEmail);
		expect(await completeLogin("abc-123", { adminEmail, auth: mine })).toBe(
			true,
		);
		expect(mine.signOut).not.toHaveBeenCalled();
		const stranger = auth("x@y.co");
		expect(await completeLogin("abc", { adminEmail, auth: stranger })).toBe(
			false,
		);
		expect(stranger.signOut).toHaveBeenCalled();
		const none = auth(null);
		expect(await completeLogin("", { adminEmail, auth: none })).toBe(false);
		expect(none.exchangeCode).not.toHaveBeenCalled();
	});

	it("logs out for this site only", async () => {
		const session = auth(adminEmail);
		await expect(
			logout({ auth: session, origin: "https://evil.test", siteOrigin: site }),
		).rejects.toMatchObject({ status: 403 });
		expect(session.signOut).not.toHaveBeenCalled();
		await logout({ auth: session, origin: site, siteOrigin: site });
		expect(session.signOut).toHaveBeenCalled();
	});
});

describe("admin server functions", () => {
	it("all start from a factory that carries the admin middleware", () => {
		expect(source.match(/createServerFn\(/g)).toHaveLength(2);
		const guarded = source.match(
			/\.middleware\(\[\s*adminMiddleware,?\s*\]\)/g,
		);
		expect(guarded).toHaveLength(2);
		const exported = source.match(/export const \w+ =\s*\w+/g) ?? [];
		expect(exported).toHaveLength(5);
		for (const line of exported)
			expect(line).toMatch(/=\s*admin(Query|Command)$/);
	});
});
