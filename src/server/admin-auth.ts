import { createMiddleware } from "@tanstack/react-start";
import type { AuthPort } from "./ports";

/**
 * One person may use the admin: ADMIN_EMAIL, with a session Supabase vouches
 * for. The client bundle also sees this module (server function stubs), so the
 * server work is imported inside `.server()`, which the compiler strips there.
 */

export class AdminError extends Error {
	constructor(readonly status: 401 | 403) {
		super(status === 401 ? "Silakan masuk dulu." : "Tidak diizinkan.");
		this.name = "AdminError";
	}
}

export function isAdminEmail(
	email: string | null,
	adminEmail: string,
): boolean {
	const normalize = (value: string) => value.trim().toLowerCase();
	return email !== null && normalize(email) === normalize(adminEmail);
}

/** The site's origin as the server saw it; `null` when the Host header disagrees. */
export function siteOriginOf(request: Request): string | null {
	const url = new URL(request.url);
	const host = request.headers.get("host");
	if (host && host.trim().toLowerCase() !== url.host) return null;
	return url.origin;
}

/** Writes must come from this site, and every call from the admin's session. */
export async function assertAdmin(input: {
	method: string;
	origin: string | null;
	siteOrigin: string | null;
	auth: AuthPort;
	adminEmail: string;
}): Promise<{ email: string }> {
	if (
		input.method !== "GET" &&
		(!input.origin || input.origin !== input.siteOrigin)
	)
		throw new AdminError(403);
	const email = await input.auth.currentUserEmail();
	if (email === null) throw new AdminError(401);
	if (!isAdminEmail(email, input.adminEmail)) throw new AdminError(403);
	return { email };
}

export const adminMiddleware = createMiddleware({ type: "function" }).server(
	async ({ next, method }) => {
		const [{ getRequest, setResponseHeader }, { appEnv }, { createAuthPort }] =
			await Promise.all([
				import("@tanstack/react-start/server"),
				import("./runtime"),
				import("./supabase"),
			]);
		const { supabase } = appEnv();
		if (!supabase) throw new AdminError(403);
		setResponseHeader("Cache-Control", "no-store");
		const request = getRequest();
		const reads = method === "GET" && request.method === "GET";
		await assertAdmin({
			method: reads ? "GET" : "POST",
			origin: request.headers.get("origin"),
			siteOrigin: siteOriginOf(request),
			auth: createAuthPort(supabase),
			adminEmail: supabase.adminEmail,
		});
		return next();
	},
);
