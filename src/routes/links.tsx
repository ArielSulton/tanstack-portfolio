import { createFileRoute } from "@tanstack/react-router";
import { LinksPage } from "../components/sections/links-page";
import { fallbackRows } from "../data/links";
import { siteUrl } from "../lib/site";
import { getPublicLinksFn } from "../server/link-fns";

const title = "Links | Ariel Sulton";
const description =
	"Portfolio, learning resources and social profiles of Ariel Sulton in one place.";
const pageUrl = `${siteUrl}/links`;

export const Route = createFileRoute("/links")({
	loader: () => getPublicLinksFn().catch(() => fallbackRows),
	component: Links,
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

function Links() {
	return <LinksPage rows={Route.useLoaderData()} />;
}
