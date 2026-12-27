// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fallbackRows } from "../../data/links";
import { profile } from "../../data/profile";
import { Route as linksRoute } from "../../routes/links";
import { Header } from "../layout/header";
import { LinksPage } from "./links-page";

async function renderAt(path: string, component: () => React.ReactNode) {
	const root = createRootRoute({ component: Outlet });
	const page = createRoute({
		getParentRoute: () => root,
		path,
		component,
	});
	const router = createRouter({
		routeTree: root.addChildren([page]),
		history: createMemoryHistory({ initialEntries: [path] }),
	});
	await router.load();
	return render(<RouterProvider router={router} />);
}

const hrefOf = (name: RegExp) =>
	screen.getByRole("link", { name }).getAttribute("href");

window.scrollTo = () => {};
window.matchMedia = (query) => ({
	matches: query === "(prefers-reduced-motion: reduce)",
	media: query,
	onchange: null,
	addListener: () => {},
	removeListener: () => {},
	addEventListener: () => {},
	removeEventListener: () => {},
	dispatchEvent: () => false,
});
window.ResizeObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

afterEach(cleanup);

describe("Links page", () => {
	it("introduces the owner with one h1 and the full award title", async () => {
		const { container } = await renderAt("/links", LinksPage);
		expect(container.querySelectorAll("h1")).toHaveLength(1);
		expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
			"Ariel Sulton",
		);
		expect(container.querySelector("main")?.id).toBe("main-content");
		expect(container.textContent).toContain(
			"Juara 1 Pilmapres Nasional Program Diploma 2026",
		);
	});

	it("shows the rows in the owner's order", async () => {
		const { container } = await renderAt("/links", LinksPage);
		expect(
			[...container.querySelectorAll(".links-title")].map(
				(title) => title.textContent,
			),
		).toEqual([
			"Free Learn & AI Tools",
			"Jasa dan Konsultasi",
			"Ebook Self-Growth",
			"Portfolio",
			"LinkedIn",
			"Rekomendasi Shopee (affiliate)",
		]);
	});

	it("links each ready row to its destination", async () => {
		await renderAt("/links", LinksPage);
		expect(hrefOf(/^Free Learn/)).toBe("https://masalabs.id");
		expect(hrefOf(/^Jasa dan Konsultasi/)).toBe("https://masalabs.id/build");
		expect(hrefOf(/^Portfolio/)).toBe("/");
		expect(hrefOf(/^LinkedIn/)).toBe(profile.linkedin);
	});

	it("marks placeholder rows as coming soon, without a link", async () => {
		const { container } = await renderAt("/links", LinksPage);
		const soon = [...container.querySelectorAll(".links-row-soon")];
		expect(soon.map((row) => row.textContent)).toEqual([
			"Ebook Self-GrowthSegera",
			"Rekomendasi Shopee (affiliate)Segera",
		]);
		for (const row of soon) expect(row.closest("a")).toBeNull();
		expect(container.textContent).not.toMatch(/excel/i);
	});

	it("gives every row a decorative thumbnail that exists", async () => {
		const { container } = await renderAt("/links", LinksPage);
		const rows = container.querySelectorAll(".links-row");
		expect(rows).toHaveLength(fallbackRows.length);
		for (const row of rows) {
			const thumb = row.querySelector(".links-thumb");
			expect(thumb, `${row.textContent} has a thumbnail`).not.toBeNull();
			expect(thumb?.getAttribute("aria-hidden")).toBe("true");
		}
		for (const image of container.querySelectorAll(".links-thumb img")) {
			expect(image.getAttribute("alt")).toBe("");
			expect(existsSync(`public${image.getAttribute("src")}`)).toBe(true);
		}
	});

	it("tells the two Instagram accounts apart and lists the other profiles", async () => {
		await renderAt("/links", LinksPage);
		for (const [name, href] of [
			[/Instagram @hey\.sulton/, "https://instagram.com/hey.sulton"],
			[/Instagram @arielsulton/, "https://instagram.com/arielsulton"],
			[/TikTok @hey\.sulton/, "https://tiktok.com/@hey.sulton"],
			[/GitHub/, profile.github],
		] as const) {
			const link = screen.getByRole("link", { name });
			expect(link.getAttribute("href")).toBe(href);
			expect(link.getAttribute("rel")).toContain("noopener");
		}
	});

	it("uses no em dash or en dash", async () => {
		const { container } = await renderAt("/links", LinksPage);
		expect(container.textContent).not.toMatch(/[—–]/);
	});

	it("has its own title and canonical URL, and is in the sitemap", () => {
		const head = linksRoute.options.head?.({} as never) as {
			meta: Record<string, string>[];
			links: Record<string, unknown>[];
		};
		expect(head.meta.find((entry) => entry.title)?.title).toBe(
			"Links | Ariel Sulton",
		);
		expect(head.links).toEqual([
			{ rel: "canonical", href: "https://arielsulton.web.id/links" },
		]);
		expect(readFileSync("public/sitemap.xml", "utf8")).toContain(
			"<loc>https://arielsulton.web.id/links</loc>",
		);
	});
});

describe("Links page with rows from the database", () => {
	it("renders the given rows, opening only outside links in a new tab", async () => {
		const { container } = await renderAt("/links", () => (
			<LinksPage
				rows={[
					{
						id: "1",
						title: "Outside",
						url: "https://a.co",
						thumbnail: "thumbs/x.webp",
						visible: true,
					},
					{
						id: "2",
						title: "Inside",
						url: "/ebook",
						thumbnail: null,
						visible: true,
					},
					{
						id: "3",
						title: "Later",
						url: null,
						thumbnail: "icon:mail",
						visible: true,
					},
				]}
			/>
		));
		expect(
			screen.getByRole("link", { name: /^Outside/ }).getAttribute("target"),
		).toBe("_blank");
		expect(
			screen.getByRole("link", { name: /^Inside/ }).getAttribute("target"),
		).toBeNull();
		expect(screen.queryByRole("link", { name: /^Later/ })).toBeNull();
		expect(
			container.querySelector(".links-thumb img")?.getAttribute("src"),
		).toBe("/media/thumbs/x.webp");
		expect(container.querySelectorAll(".links-thumb svg")).toHaveLength(2);
	});
});

describe("Header on the links page", () => {
	it("offers an English link back to the portfolio", async () => {
		await renderAt("/links", Header);
		const links = screen.getAllByRole("link", {
			name: /^Portfolio/,
			hidden: true,
		});
		expect(links.length).toBeGreaterThan(0);
		for (const link of links) expect(link.getAttribute("href")).toBe("/");
	});
});
