import {
	createFileRoute,
	Link,
	Outlet,
	useLocation,
} from "@tanstack/react-router";

export const Route = createFileRoute("/admin")({
	head: () => ({
		meta: [
			{ title: "Admin | Ariel Sulton" },
			{ name: "robots", content: "noindex, nofollow" },
		],
	}),
	headers: () => ({ "Cache-Control": "no-store", "X-Frame-Options": "DENY" }),
	errorComponent: ({ error }) => (
		<Shell>
			<p className="admin-error" role="alert">
				{error instanceof Error ? error.message : "Terjadi kesalahan."}
			</p>
			<a href="/admin/login">Ke halaman masuk</a>
		</Shell>
	),
	component: Admin,
});

function Admin() {
	const signingIn = /\/admin\/(login|callback)/.test(useLocation().pathname);
	return (
		<Shell>
			{!signingIn && (
				<nav className="admin-nav" aria-label="Admin">
					<Link to="/admin" activeOptions={{ exact: true }}>
						Links
					</Link>
					<Link to="/admin/products">Produk</Link>
					<Link to="/admin/orders">Pesanan</Link>
				</nav>
			)}
			<Outlet />
		</Shell>
	);
}

function Shell({ children }: { children: React.ReactNode }) {
	return (
		// biome-ignore lint/correctness/useUniqueElementIds: The one main landmark, targeted by the skip link.
		<main id="main-content" tabIndex={-1} className="admin-page">
			{children}
		</main>
	);
}
