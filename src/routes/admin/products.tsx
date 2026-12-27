import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
	type ProductsActions,
	ProductsAdmin,
} from "../../components/admin/products-admin";
import { uploadImage, uploadProductFile } from "../../components/admin/upload";
import { getAdminSessionFn } from "../../server/auth-fns";
import {
	deleteProductFn,
	listProductsFn,
	saveProductFn,
} from "../../server/shop-admin-fns";

export const Route = createFileRoute("/admin/products")({
	loader: async () => {
		if (!(await getAdminSessionFn()).email)
			throw redirect({ to: "/admin/login" });
		return listProductsFn();
	},
	component: Products,
});

function Products() {
	const router = useRouter();
	const changed = () => router.invalidate();
	const actions: ProductsActions = {
		async save(input) {
			await saveProductFn({ data: input });
			await changed();
		},
		async remove(id) {
			await deleteProductFn({ data: { id } });
			await changed();
		},
		uploadImage,
		uploadFile: uploadProductFile,
	};
	return <ProductsAdmin products={Route.useLoaderData()} actions={actions} />;
}
