import { createFileRoute, redirect } from "@tanstack/react-router";
import { completeLoginFn } from "../../server/auth-fns";

/** Where the emailed link lands: exchange the code, then leave. */
export const Route = createFileRoute("/admin/callback")({
	validateSearch: (search: Record<string, unknown>): { code?: string } =>
		typeof search.code === "string" ? { code: search.code } : {},
	loaderDeps: ({ search }) => search,
	loader: async ({ deps }) => {
		if (await completeLoginFn({ data: { code: deps.code ?? "" } }))
			throw redirect({ to: "/admin" });
		throw redirect({ to: "/admin/login", search: { failed: true } });
	},
});
