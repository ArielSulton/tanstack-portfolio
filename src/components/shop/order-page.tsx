import { useEffect, useRef } from "react";
import { formatRupiah } from "../../lib/shop";
import type { OrderView } from "../../server/shop-public";

const RECHECK_MS = 10_000;
const RECHECKS = 12;

const headings = {
	pending: "Menunggu pembayaran",
	paid: "Pembayaran diterima",
	expired: "Pesanan kedaluwarsa",
};

export function OrderPage({
	order,
	token,
	refresh,
}: {
	order: OrderView | null;
	token: string;
	refresh: () => void;
}) {
	const waiting = order?.status === "pending";
	const latest = useRef(refresh);
	latest.current = refresh;

	useEffect(() => {
		if (!waiting) return;
		let count = 0;
		const timer = setInterval(() => {
			latest.current();
			if (++count >= RECHECKS) clearInterval(timer);
		}, RECHECK_MS);
		return () => clearInterval(timer);
	}, [waiting]);

	return (
		// biome-ignore lint/correctness/useUniqueElementIds: One main landmark, targeted by the skip link.
		<main id="main-content" tabIndex={-1} className="shop-page" lang="id">
			<h1>{order ? headings[order.status] : "Pesanan tidak ditemukan"}</h1>
			{order ? (
				<div className="admin-card">
					<h2>{order.productTitle}</h2>
					<p className="shop-price">{formatRupiah(order.amount)}</p>
					{order.status === "pending" && (
						<>
							<p>
								Halaman ini memeriksa pembayaran secara berkala. Kalau sudah
								bayar tapi belum berubah, muat ulang sebentar lagi.
							</p>
							{order.payLink && (
								<a className="shop-button" href={order.payLink}>
									Bayar sekarang
								</a>
							)}
						</>
					)}
					{order.status === "paid" && (
						<>
							<p>Simpan link halaman ini untuk mengunduh lagi nanti.</p>
							<a
								className="shop-button"
								href={`/order/${token}/download`}
								rel="nofollow"
							>
								Unduh file
							</a>
						</>
					)}
					{order.status === "expired" && (
						<p>
							Belum ada pembayaran dalam 24 jam. Kalau sudah terlanjur bayar, DM
							Instagram @hey.sulton.
						</p>
					)}
				</div>
			) : (
				<p>Periksa lagi link dari email kamu.</p>
			)}
			{order?.status !== "pending" && order?.status !== "paid" && (
				<a className="shop-back" href="/ebook">
					Lihat ebook
				</a>
			)}
		</main>
	);
}
