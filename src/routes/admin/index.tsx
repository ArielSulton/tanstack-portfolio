import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
	type LinksActions,
	LinksAdmin,
} from "../../components/admin/links-admin";
import {
	deleteLinkFn,
	listLinksFn,
	moveLinkFn,
	prepareUploadFn,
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
		async upload(file) {
			const { key, uploadUrl } = await prepareUploadFn({
				data: { type: file.type, size: file.size },
			});
			// Straight to R2: Netlify's request limit never sees the file.
			const response = await fetch(uploadUrl, {
				method: "PUT",
				headers: { "Content-Type": file.type },
				body: file,
			}).catch(() => null);
			if (!response?.ok)
				throw new Error("Unggah gagal. Periksa aturan CORS bucket R2.");
			return key;
		},
		async logout() {
			await logoutFn();
			await router.navigate({ to: "/admin/login" });
		},
	};
	return <LinksAdmin rows={Route.useLoaderData()} actions={actions} />;
}
