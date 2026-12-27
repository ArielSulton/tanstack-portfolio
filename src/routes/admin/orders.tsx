import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
	type OrdersActions,
	OrdersAdmin,
} from "../../components/admin/orders-admin";
import { getAdminSessionFn } from "../../server/auth-fns";
import {
	listOrdersFn,
	recheckOrderFn,
	resendEmailFn,
} from "../../server/shop-admin-fns";

export const Route = createFileRoute("/admin/orders")({
	loader: async () => {
		if (!(await getAdminSessionFn()).email)
			throw redirect({ to: "/admin/login" });
		return listOrdersFn();
	},
	staleTime: 0,
	component: Orders,
});

function Orders() {
	const router = useRouter();
	const changed = () => router.invalidate();
	const actions: OrdersActions = {
		async recheck(id) {
			await recheckOrderFn({ data: { id } });
			await changed();
		},
		async resend(id) {
			await resendEmailFn({ data: { id } });
			await changed();
		},
	};
	return <OrdersAdmin orders={Route.useLoaderData()} actions={actions} />;
}
