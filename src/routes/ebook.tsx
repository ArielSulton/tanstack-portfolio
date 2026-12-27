import { createFileRoute } from "@tanstack/react-router";
import { EbookPage } from "../components/shop/ebook-page";
import { siteUrl } from "../lib/site";
import { checkoutFn, getShopFn } from "../server/shop-fns";

const title = "Ebook | Ariel Sulton";
const description = "Ebook self-growth dari Ariel Sulton.";
const pageUrl = `${siteUrl}/ebook`;

export const Route = createFileRoute("/ebook")({
	loader: () => getShopFn().catch(() => ({ items: [], buyable: false })),
	component: Ebook,
	head: () => ({
		meta: [
			{ title },
			{ name: "description", content: description },
			{ property: "og:url", content: pageUrl },
			{ property: "og:title", content: title },
			{ property: "og:description", content: description },
			{ name: "twitter:url", content: pageUrl },
			{ name: "twitter:title", content: title },
			{ name: "twitter:description", content: description },
		],
		links: [{ rel: "canonical", href: pageUrl }],
	}),
});

function Ebook() {
	const { items, buyable } = Route.useLoaderData();
	return (
		<EbookPage
			items={items}
			buyable={buyable}
			buy={(input) => checkoutFn({ data: input })}
		/>
	);
}
