import { formatRupiah } from "../lib/shop";

const escapeHtml = (text: string) =>
	text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The one message a buyer gets: their order link. */
export function orderEmail(order: {
	name: string;
	title: string;
	amount: number;
	url: string;
}): { subject: string; html: string; text: string } {
	const paid = `Pembayaran ${formatRupiah(order.amount)} untuk "${order.title}" sudah diterima.`;
	const keep =
		"Simpan email ini supaya filenya bisa diunduh lagi. Ada masalah? DM Instagram @hey.sulton.";
	return {
		subject: `Pesanan kamu: ${order.title}`,
		text: `Halo ${order.name},\n\n${paid}\n\nUnduh di sini:\n${order.url}\n\n${keep}\n`,
		html: `<p>Halo ${escapeHtml(order.name)},</p><p>${escapeHtml(paid)}</p><p><a href="${escapeHtml(order.url)}">Unduh di sini</a></p><p>${keep}</p>`,
	};
}
