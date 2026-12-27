import { describe, expect, it } from "vitest";
import { fallbackRows } from "../data/links";
import { isAllowedUrl, thumbnailSrc } from "./links";

describe("isAllowedUrl", () => {
	it.each(["/", "/ebook", "https://masalabs.id", "mailto:a@b.co"])(
		"accepts %s",
		(url) => expect(isAllowedUrl(url)).toBe(true),
	);
	it.each([
		"masalabs.id",
		"//evil.com",
		"/\\evil.com",
		"/\t/evil.com",
		"http://x.com",
		"javascript:alert(1)",
		"https://",
		"",
	])("refuses %j", (url) => expect(isAllowedUrl(url)).toBe(false));
});

describe("thumbnailSrc", () => {
	it("keeps site paths, serves uploads from /media, has no image for icons", () => {
		expect(thumbnailSrc("/images/links/masa-labs.svg")).toBe(
			"/images/links/masa-labs.svg",
		);
		expect(thumbnailSrc("thumbs/a.webp")).toBe("/media/thumbs/a.webp");
		expect(thumbnailSrc("icon:mail")).toBeNull();
		expect(thumbnailSrc(null)).toBeNull();
	});
});

describe("fallbackRows", () => {
	it("holds the six visible rows with safe links", () => {
		expect(fallbackRows.map((row) => row.title)).toEqual([
			"Free Learn & AI Tools",
			"Jasa dan Konsultasi",
			"Ebook Self-Growth",
			"Portfolio",
			"LinkedIn",
			"Rekomendasi Shopee (affiliate)",
		]);
		for (const row of fallbackRows)
			expect(row.url === null || isAllowedUrl(row.url)).toBe(true);
	});
});
