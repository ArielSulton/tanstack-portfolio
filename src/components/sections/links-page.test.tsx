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
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { fallbackRows } from "../../data/links";
import { profile } from "../../data/profile";
import { Route as linksRoute } from "../../routes/links";
import { Header } from "../layout/header";
import { Footer } from "./footer";
import { Hero } from "./hero";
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
window.IntersectionObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
	takeRecords() {
		return [];
	}
} as unknown as typeof IntersectionObserver;
window.ResizeObserver = class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

afterEach(() => {
	cleanup();
	localStorage.clear();
	document.documentElement.classList.remove("dark");
});

describe("Links page", () => {
	it("introduces the owner with one h1, a photo and one short line", async () => {
		const { container } = await renderAt("/links", LinksPage);
		expect(container.querySelectorAll("h1")).toHaveLength(1);
		expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
			"Ariel Sulton",
		);
		expect(container.querySelector("main")?.id).toBe("main-content");
		expect(container.querySelector(".links-intro p")?.textContent).toBe(
			"AI & Software Engineer · Mawapres 1 Nasional ’26",
		);
		const photo = screen.getByRole("img", { name: profile.name });
		expect(photo.getAttribute("src")).toBe("/images/avatar/links.webp");
		expect(existsSync("public/images/avatar/links.webp")).toBe(true);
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
		const rows = within(screen.getByRole("navigation", { name: "Links" }));
		expect(
			rows.getByRole("link", { name: /^LinkedIn/ }).getAttribute("href"),
		).toBe(profile.linkedin);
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

	it("ends with a footer for the hey.sulton accounts, WhatsApp and LinkedIn", async () => {
		await renderAt("/links", LinksPage);
		const links = [
			...screen.getByRole("contentinfo").querySelectorAll("a"),
		].map((link) => [link.getAttribute("aria-label"), link.href]);
		expect(links).toEqual([
			["Instagram @hey.sulton", "https://instagram.com/hey.sulton"],
			["TikTok @hey.sulton", "https://tiktok.com/@hey.sulton"],
			["WhatsApp", "https://wa.me/6285742696580"],
			["LinkedIn", profile.linkedin],
		]);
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
			{ rel: "canonical", href: "https://arielsulton.com/links" },
		]);
		expect(readFileSync("public/sitemap.xml", "utf8")).toContain(
			"<loc>https://arielsulton.com/links</loc>",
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

const contactHrefs = () =>
	screen
		.getAllByRole("link", { name: /^Contact/, hidden: true })
		.map((link) => link.getAttribute("href"));

describe.each(["/links", "/ebook", "/order/abc", "/admin", "/apps/simak"])(
	"Header on %s",
	(path) => {
		it("uses the compact menu layout at every width", async () => {
			const { container } = await renderAt(path, Header);
			expect(container.querySelector("header")?.classList).toContain(
				"is-stacked",
			);
		});

		it("sends contact to WhatsApp", async () => {
			await renderAt(path, Header);
			const hrefs = contactHrefs();
			expect(hrefs.length).toBeGreaterThan(0);
			for (const href of hrefs)
				expect(href).toBe("https://wa.me/6285742696580");
		});
	},
);

describe.each(["/ebook", "/order/abc", "/admin", "/apps/simak"])(
	"Theme on %s",
	(path) => {
		it("follows the saved theme and toggles it beside the menu button", async () => {
			localStorage.setItem("portfolio-theme", "dark");
			await renderAt(path, Header);
			const toggle = screen.getByRole("button", {
				name: "Switch to light mode",
			});
			expect(toggle.parentElement?.querySelector(".menu-toggle")).toBeTruthy();
			expect(document.documentElement.classList).toContain("dark");
			fireEvent.click(toggle);
			expect(document.documentElement.classList).not.toContain("dark");
			expect(localStorage.getItem("portfolio-theme")).toBe("light");
		});
	},
);

describe("Header on the links page", () => {
	it("stays light without forgetting the saved theme", async () => {
		localStorage.setItem("portfolio-theme", "dark");
		document.documentElement.classList.add("dark");
		await renderAt("/links", Header);
		expect(screen.queryByRole("button", { name: /mode$/ })).toBeNull();
		expect(document.documentElement.classList).not.toContain("dark");
		expect(localStorage.getItem("portfolio-theme")).toBe("dark");
	});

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

describe("Portfolio", () => {
	it("keeps its theme toggle, wide navigation and email contact", async () => {
		localStorage.setItem("portfolio-theme", "dark");
		const { container } = await renderAt("/", Header);
		expect(container.querySelector("header")?.classList).not.toContain(
			"is-stacked",
		);
		expect(
			screen.getByRole("button", { name: "Switch to light mode" }),
		).toBeTruthy();
		expect(document.documentElement.classList).toContain("dark");
		for (const href of contactHrefs())
			expect(href).toBe(`mailto:${profile.email}`);
	});

	it("names two roles in the hero", async () => {
		const { container } = await renderAt("/", Hero);
		expect(
			[...container.querySelectorAll(".hero-roles span")].map(
				(role) => role.textContent,
			),
		).toEqual(["Applied Data Science Student", "AI and Software Engineer"]);
	});

	it("keeps its own footer links", async () => {
		await renderAt("/", () => <Footer />);
		expect(
			[...screen.getByRole("contentinfo").querySelectorAll("a")].map((link) =>
				link.getAttribute("aria-label"),
			),
		).toEqual(["LinkedIn", "GitHub", "Instagram", "Email"]);
	});
});
