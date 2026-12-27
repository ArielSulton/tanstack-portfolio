import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
	type LinksActions,
	LinksAdmin,
} from "../../components/admin/links-admin";
import { uploadImage } from "../../components/admin/upload";
import {
	deleteLinkFn,
	listLinksFn,
	moveLinkFn,
	saveLinkFn,
} from "../../server/admin-fns";
import { getAdminSessionFn, logoutFn } from "../../server/auth-fns";

export const Route = createFileRoute("/admin/")({
	loader: async () => {
		if (!(await getAdminSessionFn()).email)
			throw redirect({ to: "/admin/login" });
		// Reads only: a loader must not write (an SSR request has no Origin).
		return listLinksFn();
	},
	component: Admin,
});

function Admin() {
	const router = useRouter();
	const changed = () => router.invalidate();
	const actions: LinksActions = {
		async save(input) {
			await saveLinkFn({ data: input });
			await changed();
		},
		async remove(id) {
			await deleteLinkFn({ data: { id } });
			await changed();
		},
		async move(id, direction) {
			await moveLinkFn({ data: { id, direction } });
			await changed();
		},
		upload: uploadImage,
		async logout() {
			await logoutFn();
			await router.navigate({ to: "/admin/login" });
		},
	};
	return <LinksAdmin rows={Route.useLoaderData()} actions={actions} />;
}
