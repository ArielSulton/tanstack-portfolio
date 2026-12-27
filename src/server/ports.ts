import type { LinkRow } from "../lib/links";

/** What the server needs from the outside world. Tests use in-memory fakes. */

export type NewLink = Omit<LinkRow, "id">;
export type LinkPatch = Partial<NewLink> & { position?: number };

export interface LinkStore {
	/** All rows, in page order. */
	list(): Promise<LinkRow[]>;
	insert(row: NewLink, position: number): Promise<void>;
	/** `false` when there is no row with that id. */
	update(id: string, patch: LinkPatch): Promise<boolean>;
	remove(id: string): Promise<boolean>;
}

export interface FileStore {
	/** A signed URL the browser can PUT the file to. */
	uploadUrl(key: string, contentType: string): Promise<string>;
	/** A short signed URL that downloads the file under this name. */
	downloadUrl(key: string, fileName: string): Promise<string>;
	head(key: string): Promise<{ size: number; type: string } | null>;
	read(key: string): Promise<Response>;
	remove(key: string): Promise<void>;
}

export interface AuthPort {
	currentUserEmail(): Promise<string | null>;
	sendLoginLink(email: string, redirectTo: string): Promise<void>;
	exchangeCode(code: string): Promise<void>;
	signOut(): Promise<void>;
}
