// @vitest-environment node
import { describe, expect, it } from "vitest";
import { FILE_KEY, formatRupiah } from "../lib/shop";
import { readEnv } from "./env";
import { readOrderToken, signOrder } from "./order-token";

const secret = "s".repeat(32);
const full = {
	SITE_URL: "https://site.test/",
	ORDER_SECRET: secret,
	MAYAR_ENV: "sandbox",
	MAYAR_API_KEY: "mk",
	RESEND_API_KEY: "rk",
	EMAIL_FROM: "Toko <toko@site.test>",
};

describe("shop env", () => {
	it("reads the three groups", () => {
		const env = readEnv(full);
		expect(env.shop).toEqual({
			siteUrl: "https://site.test",
			orderSecret: secret,
		});
		expect(env.mayar).toEqual({
			baseUrl: "https://api.mayar.io/hl/v2",
			apiKey: "mk",
		});
		expect(env.email).toEqual({
			apiKey: "rk",
			from: "Toko <toko@site.test>",
		});
		expect(readEnv({ ...full, MAYAR_ENV: "production" }).mayar?.baseUrl).toBe(
			"https://api.mayar.id/hl/v2",
		);
	});

	it("turns a group off when a value is missing or unsafe", () => {
		expect(readEnv({ ...full, MAYAR_ENV: "prod" }).mayar).toBeNull();
		expect(readEnv({ ...full, MAYAR_ENV: "constructor" }).mayar).toBeNull();
		expect(readEnv({ ...full, MAYAR_API_KEY: "" }).mayar).toBeNull();
		expect(readEnv({ ...full, ORDER_SECRET: "short" }).shop).toBeNull();
		expect(readEnv({ ...full, SITE_URL: undefined }).shop).toBeNull();
		expect(readEnv({ ...full, EMAIL_FROM: " " }).email).toBeNull();
	});
});

describe("order token", () => {
	const id = "0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70";

	it("names its order", async () => {
		const token = await signOrder(id, secret);
		expect(token.startsWith(`${id}.`)).toBe(true);
		expect(await readOrderToken(token, secret)).toBe(id);
	});

	it("is refused when altered", async () => {
		const token = await signOrder(id, secret);
		const signature = token.slice(token.indexOf(".") + 1);
		const flipped = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
		for (const bad of [
			`${id.replace("0b", "1b")}.${signature}`,
			`${id}.${flipped}`,
			`${id}.${signature}x`,
			`${id}.!!`,
			id,
			"",
		])
			expect(await readOrderToken(bad, secret), bad).toBeNull();
		expect(await readOrderToken(token, "t".repeat(32))).toBeNull();
	});
});

describe("shop values", () => {
	it("formats rupiah and recognises upload keys", () => {
		expect(formatRupiah(49000)).toBe("Rp49.000");
		expect(formatRupiah(0)).toBe("Rp0");
		const key = "files/0b7f3c1e-9a54-4d0e-8f43-2c6a1b9d5e70.pdf";
		expect(FILE_KEY.test(key)).toBe(true);
		expect(FILE_KEY.test(key.replace("files", "thumbs"))).toBe(false);
		expect(FILE_KEY.test(key.replace("pdf", "exe"))).toBe(false);
	});
});
