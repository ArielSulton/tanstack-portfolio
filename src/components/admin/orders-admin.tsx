import { formatRupiah, type Order } from "../../lib/shop";
import { Button } from "../ui/button";
import { ActionStatus, useAction } from "./use-action";

export type AdminOrder = Order & {
	productTitle: string;
	/** For paid orders, to send by hand. */
	orderUrl: string | null;
};

export type OrdersActions = {
	recheck(id: string): Promise<void>;
	resend(id: string): Promise<void>;
};

const statuses = {
	pending: "Menunggu",
	paid: "Dibayar",
	expired: "Kedaluwarsa",
};

// The same zone on the server and in the browser, so hydration matches.
const when = new Intl.DateTimeFormat("id-ID", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Jakarta",
});

function OrderCard({
	order,
	actions,
}: {
	order: AdminOrder;
	actions: OrdersActions;
}) {
	const { error, done, busy, run, setDone } = useAction();
	const paid = order.status === "paid";
	const act = (work: (id: string) => Promise<void>) =>
		run(async () => {
			await work(order.id);
			setDone(true);
		});

	return (
		<article
			className="admin-card"
			aria-label={`Pesanan: ${order.buyerName}, ${when.format(new Date(order.createdAt))}`}
		>
			<div className="admin-head">
				<h2>{order.productTitle}</h2>
				<strong>{statuses[order.status]}</strong>
			</div>
			<p>
				{formatRupiah(order.amount)}, {when.format(new Date(order.createdAt))}
			</p>
			<p>
				{order.buyerName}, {order.buyerEmail}, {order.buyerMobile}
			</p>
			{paid && (
				<p>{order.emailSentAt ? "Email terkirim" : "Email belum terkirim"}</p>
			)}
			{order.orderUrl && (
				<label className="admin-field">
					Link pesanan
					<input
						className="admin-input"
						readOnly
						value={order.orderUrl}
						onFocus={(event) => event.target.select()}
					/>
				</label>
			)}
			<ActionStatus
				error={error}
				done={done && (paid ? "Email dikirim ulang." : "Sudah dicek.")}
			/>
			<div className="admin-buttons">
				<Button
					type="button"
					variant="outline"
					disabled={busy}
					onClick={() => act(paid ? actions.resend : actions.recheck)}
				>
					{paid ? "Kirim ulang email" : "Cek pembayaran"}
				</Button>
			</div>
		</article>
	);
}

export function OrdersAdmin({
	orders,
	actions,
}: {
	orders: AdminOrder[];
	actions: OrdersActions;
}) {
	return (
		<>
			<div className="admin-head">
				<h1>Pesanan</h1>
				<span>100 terbaru</span>
			</div>
			{orders.length === 0 && <p>Belum ada pesanan.</p>}
			{orders.map((order) => (
				<OrderCard key={order.id} order={order} actions={actions} />
			))}
		</>
	);
}
