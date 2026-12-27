/** A row of the /links page, as stored and as shown. */
export type LinkRow = {
	id: string;
	title: string;
	/** `null` marks a placeholder that shows "Segera". */
	url: string | null;
	/** A site path, `icon:<name>`, or an uploaded `thumbs/…` key. */
	thumbnail: string | null;
	visible: boolean;
};

export const ICON_NAMES = [
	"book-open",
	"linkedin",
	"shopping-bag",
	"file-text",
	"mail",
	"link",
] as const;
export type IconName = (typeof ICON_NAMES)[number];

/** Upload types for thumbnails, with the extension each is stored under. */
export const UPLOAD_TYPES: Record<string, string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/webp": "webp",
	"image/avif": "avif",
};
export const MAX_THUMBNAIL_BYTES = 1_048_576;

export function isAllowedUrl(url: string): boolean {
	// Browsers drop tabs and newlines from URLs and read "\" as "/".
	if (/[\s\\]/.test(url)) return false;
	if (url.startsWith("/")) return !url.startsWith("//");
	if (url.startsWith("mailto:")) return url.length > "mailto:".length;
	return url.startsWith("https://") && URL.canParse(url);
}

export function thumbnailSrc(thumbnail: string | null): string | null {
	if (thumbnail?.startsWith("/")) return thumbnail;
	if (thumbnail?.startsWith("thumbs/")) return `/media/${thumbnail}`;
	return null;
}

/** The only keys an uploaded thumbnail can have: `thumbs/<uuid>.<ext>`. */
export const THUMBNAIL_KEY =
	/^thumbs\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|avif)$/;
