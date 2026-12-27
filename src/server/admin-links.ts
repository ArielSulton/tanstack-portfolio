import {
	ICON_NAMES,
	isAllowedUrl,
	MAX_THUMBNAIL_BYTES,
	THUMBNAIL_KEY,
	UPLOAD_TYPES,
} from "../lib/links";
import type { FileStore, LinkStore } from "./ports";

/** What the admin may do to the rows of /links. */

export type LinkInput = {
	id?: string;
	title: string;
	url: string | null;
	thumbnail: string | null;
	visible: boolean;
};

/** Its message is shown to the admin. */
export class AdminInputError extends Error {}

const MISSING = "Baris tidak ditemukan.";
const BAD_UPLOAD = "Gambar harus png, jpg, webp, atau avif, maksimal 1 MB.";

export function parseLinkInput(data: unknown): LinkInput {
	const raw = (data ?? {}) as Record<string, unknown>;
	const text = (value: unknown) => value === null || typeof value === "string";
	if (
		(raw.id !== undefined && typeof raw.id !== "string") ||
		typeof raw.title !== "string" ||
		!text(raw.url) ||
		!text(raw.thumbnail) ||
		typeof raw.visible !== "boolean"
	)
		throw new AdminInputError("Data tidak valid.");
	return {
		...(typeof raw.id === "string" && { id: raw.id }),
		title: raw.title,
		url: raw.url as string | null,
		thumbnail: raw.thumbnail as string | null,
		visible: raw.visible,
	};
}

export const isUpload = (
	thumbnail: string | null | undefined,
): thumbnail is string => Boolean(thumbnail && THUMBNAIL_KEY.test(thumbnail));

export function isKnownThumbnail(thumbnail: string): boolean {
	if (thumbnail.startsWith("/")) return isAllowedUrl(thumbnail);
	if (thumbnail.startsWith("icon:"))
		return (ICON_NAMES as readonly string[]).includes(thumbnail.slice(5));
	return isUpload(thumbnail);
}

/** The browser uploads straight to R2, so what arrived is checked here. */
export async function checkUpload(key: string, files: FileStore | null) {
	if (!files) throw new AdminInputError("Penyimpanan R2 belum dikonfigurasi.");
	const object = await files.head(key);
	const extension = key.slice(key.lastIndexOf(".") + 1);
	if (
		object &&
		object.size <= MAX_THUMBNAIL_BYTES &&
		UPLOAD_TYPES[object.type] === extension
	)
		return;
	if (object) await files.remove(key);
	throw new AdminInputError(BAD_UPLOAD);
}

/** An object left behind costs a few KB; it must not fail the change that was made. */
export async function discard(key: string, files: FileStore | null) {
	try {
		await files?.remove(key);
	} catch (error) {
		console.error("admin: could not remove an old upload", error);
	}
}

async function renumber(ids: string[], store: LinkStore) {
	await Promise.all(ids.map((id, position) => store.update(id, { position })));
}

export async function saveLink(
	input: LinkInput,
	store: LinkStore,
	files: FileStore | null,
): Promise<void> {
	const title = input.title.trim();
	const url = input.url?.trim() || null;
	const thumbnail = input.thumbnail?.trim() || null;
	if (!title || title.length > 80)
		throw new AdminInputError("Judul wajib diisi, maksimal 80 karakter.");
	if (url && !isAllowedUrl(url))
		throw new AdminInputError(
			"URL harus diawali https://, mailto:, atau / (contoh: https://masalabs.id).",
		);
	if (thumbnail && !isKnownThumbnail(thumbnail))
		throw new AdminInputError("Thumbnail tidak dikenali.");

	const rows = await store.list();
	const existing = rows.find((row) => row.id === input.id);
	if (input.id && !existing) throw new AdminInputError(MISSING);
	if (isUpload(thumbnail) && thumbnail !== existing?.thumbnail)
		await checkUpload(thumbnail, files);

	const row = { title, url, thumbnail, visible: input.visible };
	if (!existing) return store.insert(row, rows.length);
	if (!(await store.update(existing.id, row)))
		throw new AdminInputError(MISSING);
	if (isUpload(existing.thumbnail) && existing.thumbnail !== thumbnail)
		await discard(existing.thumbnail, files);
}

export async function deleteLink(
	id: string,
	store: LinkStore,
	files: FileStore | null,
): Promise<void> {
	const rows = await store.list();
	const row = rows.find((item) => item.id === id);
	if (!row || !(await store.remove(id))) throw new AdminInputError(MISSING);
	if (isUpload(row.thumbnail)) await discard(row.thumbnail, files);
	// Positions stay within 0..n-1, so a new row (position n) is always last.
	await renumber(
		rows.filter((item) => item.id !== id).map((item) => item.id),
		store,
	);
}

export async function moveLink(
	id: string,
	direction: "up" | "down",
	store: LinkStore,
): Promise<void> {
	const ids = (await store.list()).map((row) => row.id);
	const from = ids.indexOf(id);
	if (from < 0) throw new AdminInputError(MISSING);
	const to = direction === "up" ? from - 1 : from + 1;
	if (to < 0 || to >= ids.length) return;
	[ids[from], ids[to]] = [ids[to] as string, id];
	await renumber(ids, store);
}

export async function prepareUpload(
	file: { type: string; size: number },
	files: FileStore | null,
	newId: () => string,
): Promise<{ key: string; uploadUrl: string }> {
	if (!files) throw new AdminInputError("Penyimpanan R2 belum dikonfigurasi.");
	if (
		!Object.hasOwn(UPLOAD_TYPES, file.type) ||
		!(file.size > 0 && file.size <= MAX_THUMBNAIL_BYTES)
	)
		throw new AdminInputError(BAD_UPLOAD);
	const key = `thumbs/${newId()}.${UPLOAD_TYPES[file.type]}`;
	return { key, uploadUrl: await files.uploadUrl(key, file.type) };
}
