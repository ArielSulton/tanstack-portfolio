import { type FormEvent, useState } from "react";
import { type LinkRow, thumbnailSrc } from "../../lib/links";
import { formatRupiah } from "../../lib/shop";
import type { CheckoutInput } from "../../server/checkout";
import type { ShopItem } from "../../server/shop-public";

type Buy = (
	input: CheckoutInput,
) => Promise<{ payLink: string } | { error: string }>;

const fields = [
	{ name: "name", label: "Nama", type: "text", autoComplete: "name" },
	{ name: "email", label: "Email", type: "email", autoComplete: "email" },
	{ name: "mobile", label: "Nomor HP", type: "tel", autoComplete: "tel" },
] as const;

function BuyForm({
	productId,
	buy,
	go,
}: {
	productId: string;
	buy: Buy;
	go: (url: string) => void;
}) {
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const text = (name: string) => String(data.get(name) ?? "");
		setError("");
		setBusy(true);
		try {
			const result = await buy({
				productId,
				name: text("name"),
				email: text("email"),
				mobile: text("mobile"),
				website: text("website"),
			});
			// Stay busy while the browser leaves for the payment page.
			if ("payLink" in result) return go(result.payLink);
			setError(result.error);
		} catch {
			setError("Pesanan belum terkirim. Periksa koneksi lalu coba lagi.");
		}
		setBusy(false);
	}

	return (
		<form className="shop-form" onSubmit={submit}>
			{fields.map(({ label, ...field }) => (
				<label key={field.name} className="admin-field">
					{label}
					<input className="admin-input" required {...field} />
				</label>
			))}
			{/* Honeypot: people never see it, bots fill it. */}
			<input
				className="shop-trap"
				name="website"
				tabIndex={-1}
				autoComplete="off"
				aria-hidden="true"
			/>
			<p className="shop-note">
				Link unduhan dikirim ke email ini setelah pembayaran.
			</p>
			{error && (
				<p className="admin-error" role="alert">
					{error}
				</p>
			)}
			<button type="submit" className="shop-button" disabled={busy}>
				{busy ? "Membuka pembayaran..." : "Lanjut bayar"}
			</button>
		</form>
	);
}

function Cover({ thumbnail }: { thumbnail: LinkRow["thumbnail"] }) {
	const src = thumbnailSrc(thumbnail);
	return src ? <img className="shop-cover" src={src} alt="" /> : null;
}

export function EbookPage({
	items,
	buyable,
	buy,
	go = (url) => window.location.assign(url),
}: {
	items: ShopItem[];
	buyable: boolean;
	buy: Buy;
	go?: (url: string) => void;
}) {
	const [openId, setOpenId] = useState<string | null>(null);

	return (
		// biome-ignore lint/correctness/useUniqueElementIds: One main landmark, targeted by the skip link.
		<main id="main-content" tabIndex={-1} className="shop-page" lang="id">
			<h1>Ebook</h1>
			{items.length === 0 && <p>Segera hadir.</p>}
			{items.map((item) => (
				<article key={item.id} className="admin-card">
					<Cover thumbnail={item.thumbnail} />
					<h2>{item.title}</h2>
					<p className="shop-description">{item.description}</p>
					<p className="shop-price">{formatRupiah(item.price)}</p>
					{!buyable && <p className="shop-note">Pembelian belum dibuka.</p>}
					{buyable &&
						(openId === item.id ? (
							<BuyForm productId={item.id} buy={buy} go={go} />
						) : (
							<button
								type="button"
								className="shop-button"
								onClick={() => setOpenId(item.id)}
							>
								Beli
							</button>
						))}
				</article>
			))}
			<a className="shop-back" href="/links">
				Kembali ke links
			</a>
		</main>
	);
}
