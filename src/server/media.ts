import { THUMBNAIL_KEY, UPLOAD_TYPES } from "../lib/links";
import type { FileStore } from "./ports";

/**
 * The one public way out of the private bucket, for thumbnails only. The
 * content type comes from the key, never from what was uploaded.
 */
export async function serveMedia(
	key: string,
	files: FileStore | null,
): Promise<Response> {
	const extension = THUMBNAIL_KEY.exec(key)?.[1];
	const notFound = new Response(null, { status: 404 });
	if (!extension || !files) return notFound;
	const object = await files.read(key);
	if (!object.ok) return notFound;
	const type = Object.keys(UPLOAD_TYPES).find(
		(mime) => UPLOAD_TYPES[mime] === extension,
	);
	return new Response(object.body, {
		headers: {
			"Content-Type": type ?? "application/octet-stream",
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "public, max-age=31536000, immutable",
		},
	});
}
