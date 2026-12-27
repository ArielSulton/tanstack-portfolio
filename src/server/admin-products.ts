import {
	FILE_KEY,
	FILE_TYPES,
	formatRupiah,
	MAX_FILE_BYTES,
	MAX_PRICE,
	type Order,
	type ProductKind,
} from "../lib/shop";
import {
	AdminInputError,
	checkUpload,
	discard,
	isKnownThumbnail,
	isUpload,
} from "./admin-links";
import type { ShopEnv } from "./env";
import { fulfil, sendOrderEmail } from "./fulfil";
import { signOrder } from "./order-token";
import type { FileStore } from "./ports";
import type { ProductStore, ShopDeps } from "./shop-ports";

/** What the admin may do to products and orders. */

export type ProductInput = {
	id?: string;
	kind: ProductKind;
	title: string;
	description: string;
	price: number;
	thumbnail: string | null;
	/** A newly uploaded file; `null` keeps the current one. */
	file: { key: string; name: string } | null;
	published: boolean;
};

const MISSING = "Produk tidak ditemukan.";
const NO_ORDER = "Pesanan tidak ditemukan.";
const NO_R2 = "Penyimpanan R2 belum dikonfigurasi.";
const BAD_FILE = "File harus pdf, epub, xlsx, atau zip, maksimal 100 MB.";

export function parseProductInput(data: unknown): ProductInput {
	const raw = (data ?? {}) as Record<string, unknown>;
	const file = raw.file as Record<string, unknown> | null;
	if (
		(raw.id !== undefined && typeof raw.id !== "string") ||
		(raw.kind !== "ebook" && raw.kind !== "excel") ||
		typeof raw.title !== "string" ||
		typeof raw.description !== "string" ||
		typeof raw.price !== "number" ||
		(raw.thumbnail !== null && typeof raw.thumbnail !== "string") ||
		typeof raw.published !== "boolean" ||
		(file !== null &&
			(typeof file?.key !== "string" || typeof file.name !== "string"))
	)
		throw new AdminInputError("Data tidak valid.");
	return {
		...(typeof raw.id === "string" && { id: raw.id }),
		kind: raw.kind,
		title: raw.title,
		description: raw.description,
		price: raw.price,
		thumbnail: raw.thumbnail,
		file: file && { key: file.key as string, name: file.name as string },
		published: raw.published,
	};
}

/** The browser uploads straight to R2, so what arrived is checked here. */
async function checkFile(key: string, files: FileStore | null) {
	if (!files) throw new AdminInputError(NO_R2);
	const extension = FILE_KEY.exec(key)?.[1];
	if (!extension) throw new AdminInputError(BAD_FILE);
	const object = await files.head(key);
	if (
		object &&
		object.size > 0 &&
		object.size <= MAX_FILE_BYTES &&
		object.type === FILE_TYPES[extension]
	)
		return object.size;
	if (object) await files.remove(key);
	throw new AdminInputError(BAD_FILE);
}

export async function saveProduct(
	input: ProductInput,
	products: ProductStore,
	files: FileStore | null,
): Promise<void> {
	const title = input.title.trim();
	const description = input.description.trim();
	const { price, thumbnail, published } = input;
	if (!title || title.length > 120)
		throw new AdminInputError("Judul wajib diisi, maksimal 120 karakter.");
	if (description.length > 2000)
		throw new AdminInputError("Deskripsi maksimal 2000 karakter.");
	if (!Number.isInteger(price) || price < 0 || price > MAX_PRICE)
		throw new AdminInputError(
			`Harga harus bilangan bulat dari 0 sampai ${formatRupiah(MAX_PRICE)}.`,
		);
	if (thumbnail && !isKnownThumbnail(thumbnail))
		throw new AdminInputError("Thumbnail tidak dikenali.");

	const existing = input.id ? await products.get(input.id) : null;
	if (input.id && !existing) throw new AdminInputError(MISSING);

	let { fileKey = null, fileName = null, fileSize = null } = existing ?? {};
	if (input.file && input.file.key !== fileKey) {
		fileSize = await checkFile(input.file.key, files);
		fileKey = input.file.key;
		fileName = input.file.name.trim().slice(0, 200) || null;
	}
	if (published && (!fileKey || price <= 0))
		throw new AdminInputError(
			"Untuk terbit, produk perlu file dan harga di atas 0.",
		);
	if (isUpload(thumbnail) && thumbnail !== existing?.thumbnail)
		await checkUpload(thumbnail, files);

	const product = {
		kind: input.kind,
		title,
		description,
		price,
		thumbnail,
		fileKey,
		fileName,
		fileSize,
		published,
	};
	if (!existing) return products.insert(product);
	if (!(await products.update(existing.id, product)))
		throw new AdminInputError(MISSING);
	if (existing.fileKey && existing.fileKey !== fileKey)
		await discard(existing.fileKey, files);
	if (isUpload(existing.thumbnail) && existing.thumbnail !== thumbnail)
		await discard(existing.thumbnail, files);
}

export async function deleteProduct(
	id: string,
	products: ProductStore,
	files: FileStore | null,
): Promise<void> {
	const product = await products.get(id);
	const result = product ? await products.remove(id) : "missing";
	if (result === "has-orders")
		throw new AdminInputError(
			"Produk ini sudah punya pesanan. Sembunyikan saja dengan menghapus centang Terbit.",
		);
	if (!product || result === "missing") throw new AdminInputError(MISSING);
	if (product.fileKey) await discard(product.fileKey, files);
	if (isUpload(product.thumbnail)) await discard(product.thumbnail, files);
}

export async function prepareFileUpload(
	file: { name: string; size: number },
	files: FileStore | null,
	newId: () => string,
): Promise<{ key: string; uploadUrl: string; contentType: string }> {
	if (!files) throw new AdminInputError(NO_R2);
	const extension = file.name.slice(file.name.lastIndexOf(".") + 1);
	const type = extension.toLowerCase();
	if (
		!file.name.includes(".") ||
		!Object.hasOwn(FILE_TYPES, type) ||
		!(file.size > 0 && file.size <= MAX_FILE_BYTES)
	)
		throw new AdminInputError(BAD_FILE);
	const contentType = FILE_TYPES[type] as string;
	const key = `files/${newId()}.${type}`;
	return {
		key,
		uploadUrl: await files.uploadUrl(key, contentType),
		contentType,
	};
}

export async function recheckOrder(id: string, deps: ShopDeps): Promise<void> {
	const order = await deps.orders.get(id);
	if (!order) throw new AdminInputError(NO_ORDER);
	if (!(await fulfil(order, deps)).reached)
		throw new AdminInputError("Mayar tidak menjawab. Coba lagi sebentar lagi.");
}

/** Sends again even if one was sent, under a new key so Resend does not drop it. */
export async function resendEmail(id: string, deps: ShopDeps): Promise<void> {
	const order = await deps.orders.get(id);
	if (!order) throw new AdminInputError(NO_ORDER);
	if (order.status !== "paid")
		throw new AdminInputError(
			"Email hanya bisa dikirim untuk pesanan yang sudah dibayar.",
		);
	try {
		await sendOrderEmail(order, deps, `order-${id}-${deps.now().getTime()}`);
	} catch (error) {
		console.error("admin: resend failed", id, error);
		throw new AdminInputError(
			"Email gagal dikirim. Periksa pengaturan Resend.",
		);
	}
}

/** For a buyer whose email never arrived: the owner can send the link by hand. */
export function withOrderLinks<T extends Order>(
	orders: T[],
	shop: ShopEnv | null,
): Promise<(T & { orderUrl: string | null })[]> {
	return Promise.all(
		orders.map(async (order) => ({
			...order,
			orderUrl:
				shop && order.status === "paid"
					? `${shop.siteUrl}/order/${await signOrder(order.id, shop.orderSecret)}`
					: null,
		})),
	);
}
