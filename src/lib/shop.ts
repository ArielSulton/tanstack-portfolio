/** What the store sells and records. */

export type ProductKind = "ebook" | "excel";

export type Product = {
	id: string;
	kind: ProductKind;
	title: string;
	description: string;
	/** Whole rupiah. */
	price: number;
	thumbnail: string | null;
	fileKey: string | null;
	fileName: string | null;
	fileSize: number | null;
	published: boolean;
};

export type OrderStatus = "pending" | "paid" | "expired";

export type Order = {
	id: string;
	productId: string;
	buyerName: string;
	buyerEmail: string;
	buyerMobile: string;
	/** The price when the order was made. */
	amount: number;
	status: OrderStatus;
	invoiceId: string | null;
	payLink: string | null;
	createdAt: string;
	paidAt: string | null;
	emailSentAt: string | null;
	/** When Mayar was last asked about it. */
	checkedAt: string | null;
};

/** Product files, by extension, with the content type each is stored under. */
export const FILE_TYPES: Record<string, string> = {
	pdf: "application/pdf",
	epub: "application/epub+zip",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	zip: "application/zip",
};
export const MAX_FILE_BYTES = 104_857_600;
export const MAX_PRICE = 100_000_000;

/** The only keys a product file can have: `files/<uuid>.<ext>`. */
export const FILE_KEY =
	/^files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|epub|xlsx|zip)$/;

export function formatRupiah(amount: number): string {
	return `Rp${new Intl.NumberFormat("id-ID").format(amount)}`;
}
