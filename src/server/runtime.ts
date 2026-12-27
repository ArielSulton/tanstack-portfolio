import { readEnv } from "./env";
import { createLinkStore } from "./link-store";
import type { FileStore, LinkStore } from "./ports";
import { createFileStore } from "./r2";

/** Wires the ports to this deployment's environment. Server only. */

export const appEnv = () => readEnv(process.env);

export function linkStore(): LinkStore | null {
	const { supabase } = appEnv();
	return supabase && createLinkStore(supabase);
}

export function fileStore(): FileStore | null {
	const { r2 } = appEnv();
	return r2 && createFileStore(r2);
}
