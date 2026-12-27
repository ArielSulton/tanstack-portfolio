import { createFileRoute, useRouter } from "@tanstack/react-router";
import { OrderPage } from "../../../components/shop/order-page";
import { getOrderFn } from "../../../server/shop-fns";

export const Route = createFileRoute("/order/$token/")({
	loader: ({ params }) => getOrderFn({ data: params.token }),
	// Always ask again: the answer changes when the payment arrives.
	staleTime: 0,
	component: Order,
	errorComponent: Unavailable,
	// The link in the address bar is the key to the download.
	headers: () => ({
		"Cache-Control": "no-store",
		"Referrer-Policy": "no-referrer",
	}),
	head: () => ({
		meta: [
			{ title: "Pesanan | Ariel Sulton" },
			{ name: "robots", content: "noindex, nofollow" },
			{ name: "referrer", content: "no-referrer" },
		],
	}),
});

function Order() {
	const router = useRouter();
	return (
		<OrderPage
			order={Route.useLoaderData()}
			token={Route.useParams().token}
			refresh={() => void router.invalidate()}
		/>
	);
}

function Unavailable() {
	return (
		// biome-ignore lint/correctness/useUniqueElementIds: One main landmark, targeted by the skip link.
		<main id="main-content" tabIndex={-1} className="shop-page" lang="id">
			<h1>Pesanan belum bisa dibuka</h1>
			<p>Muat ulang halaman ini sebentar lagi. Link pesananmu tetap berlaku.</p>
		</main>
	);
}
