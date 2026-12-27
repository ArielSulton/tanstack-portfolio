import { fallbackRows } from "../data/links";
import type { LinkRow } from "../lib/links";
import type { LinkStore } from "./ports";

/** The rows visitors see. The page never goes blank because the database is down. */
export async function publicRows(store: LinkStore | null): Promise<LinkRow[]> {
	if (!store) return fallbackRows;
	try {
		return (await store.list()).filter((row) => row.visible);
	} catch (error) {
		console.error(
			"links: read failed",
			error instanceof Error ? error.message : "",
		);
		return fallbackRows;
	}
}
