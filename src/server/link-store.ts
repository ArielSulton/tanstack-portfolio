import { asc, eq } from "drizzle-orm";
import { linkRows } from "../db/schema";
import { type Database, run } from "./database";
import type { LinkStore } from "./ports";

/** No TanStack imports: the keep-alive Netlify function bundles this file. */

export function createLinkStore(db: Database): LinkStore {
	return {
		list: () =>
			run(
				"list",
				db
					.select({
						id: linkRows.id,
						title: linkRows.title,
						url: linkRows.url,
						thumbnail: linkRows.thumbnail,
						visible: linkRows.visible,
					})
					.from(linkRows)
					.orderBy(asc(linkRows.position), asc(linkRows.createdAt)),
			),
		async insert(row, position) {
			await run("insert", db.insert(linkRows).values({ ...row, position }));
		},
		async update(id, patch) {
			const changed = await run(
				"update",
				db
					.update(linkRows)
					.set({ ...patch, updatedAt: new Date() })
					.where(eq(linkRows.id, id))
					.returning({ id: linkRows.id }),
			);
			return changed.length > 0;
		},
		async remove(id) {
			const removed = await run(
				"remove",
				db
					.delete(linkRows)
					.where(eq(linkRows.id, id))
					.returning({ id: linkRows.id }),
			);
			return removed.length > 0;
		},
	};
}
