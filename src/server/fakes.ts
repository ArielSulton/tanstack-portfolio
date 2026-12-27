import type { LinkRow } from "../lib/links";
import type { FileStore, LinkStore } from "./ports";

/** In-memory ports for tests. */

export function row(patch: Partial<LinkRow> & { id: string }): LinkRow {
	return {
		title: "Row",
		url: null,
		thumbnail: null,
		visible: true,
		...patch,
	};
}

export function memoryLinks(initial: LinkRow[]): LinkStore {
	const rows = initial.map((item, position) => ({ ...item, position }));
	const sorted = () => [...rows].sort((a, b) => a.position - b.position);
	return {
		async list() {
			return sorted().map(({ position: _, ...item }) => item);
		},
		async insert(item, position) {
			rows.push({ ...item, id: `new-${rows.length}`, position });
		},
		async update(id, patch) {
			const found = rows.find((item) => item.id === id);
			if (found) Object.assign(found, patch);
			return Boolean(found);
		},
		async remove(id) {
			const at = rows.findIndex((item) => item.id === id);
			if (at >= 0) rows.splice(at, 1);
			return at >= 0;
		},
	};
}

export function memoryFiles(
	initial: Record<string, { size: number; type: string }> = {},
): FileStore & { objects: Map<string, { size: number; type: string }> } {
	const objects = new Map(Object.entries(initial));
	return {
		objects,
		async uploadUrl(key) {
			return `https://upload.test/${key}`;
		},
		async downloadUrl(key) {
			return `https://download.test/${key}`;
		},
		async head(key) {
			return objects.get(key) ?? null;
		},
		async read(key) {
			return objects.has(key)
				? new Response("bytes")
				: new Response(null, { status: 404 });
		},
		async remove(key) {
			objects.delete(key);
		},
	};
}
