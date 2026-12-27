import { createFileRoute, Outlet } from "@tanstack/react-router";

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
	component: () => (
		<Shell>
			<Outlet />
		</Shell>
	),
});

function Shell({ children }: { children: React.ReactNode }) {
	return (
		// biome-ignore lint/correctness/useUniqueElementIds: The one main landmark, targeted by the skip link.
		<main id="main-content" tabIndex={-1} className="admin-page">
			{children}
		</main>
	);
}
