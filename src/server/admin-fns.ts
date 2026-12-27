import { createServerFn } from "@tanstack/react-start";
import { adminMiddleware } from "./admin-auth";
import {
	AdminInputError,
	deleteLink,
	moveLink,
	parseLinkInput,
	prepareUpload,
	saveLink,
} from "./admin-links";

/**
 * The admin's server functions. Start each one from `adminQuery` (reads) or
 * `adminCommand` (writes), so none can skip the session and origin checks.
 */
const adminQuery = createServerFn({ method: "GET" }).middleware([
	adminMiddleware,
]);
const adminCommand = createServerFn({ method: "POST" }).middleware([
	adminMiddleware,
]);

async function stores() {
	const { linkStore, fileStore } = await import("./runtime");
	const links = linkStore();
	if (!links) throw new AdminInputError("Supabase belum dikonfigurasi.");
	return { links, files: fileStore() };
}

const fields = (data: unknown) => (data ?? {}) as Record<string, unknown>;

export const listLinksFn = adminQuery.handler(async () => {
	const { links } = await stores();
	return links.list();
});

export const saveLinkFn = adminCommand
	.validator(parseLinkInput)
	.handler(async ({ data }) => {
		const { links, files } = await stores();
		await saveLink(data, links, files);
	});

export const deleteLinkFn = adminCommand
	.validator((data: { id: string }) => ({ id: String(fields(data).id) }))
	.handler(async ({ data }) => {
		const { links, files } = await stores();
		await deleteLink(data.id, links, files);
	});

export const moveLinkFn = adminCommand
	.validator((data: { id: string; direction: "up" | "down" }) => ({
		id: String(fields(data).id),
		direction: fields(data).direction === "up" ? "up" : "down",
	}))
	.handler(async ({ data }) => {
		const { links } = await stores();
		await moveLink(data.id, data.direction as "up" | "down", links);
	});

export const prepareUploadFn = adminCommand
	.validator((data: { type: string; size: number }) => ({
		type: String(fields(data).type),
		size: Number(fields(data).size),
	}))
	.handler(async ({ data }) => {
		const { files } = await stores();
		return prepareUpload(data, files, () => crypto.randomUUID());
	});
