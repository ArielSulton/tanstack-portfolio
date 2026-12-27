import { AdminError, isAdminEmail } from "./admin-auth";
import type { AuthPort } from "./ports";

/** Login, callback and logout for the single admin, with ports passed in. */

type Deps = { adminEmail: string; auth: AuthPort };
type Origins = { origin: string | null; siteOrigin: string | null };

/**
 * A link is sent only to the configured address, for a request from this site.
 * Everything else takes the decoy (same cookies, no network), and the reply and
 * its timing are the same, so nothing tells which address is the admin's.
 */
export async function requestLoginLink(
	email: string,
	deps: Deps &
		Origins & {
			decoy: Pick<AuthPort, "sendLoginLink">;
			/** Starts the minimum reply time. */
			wait: () => Promise<void>;
		},
): Promise<{ ok: true }> {
	const floor = deps.wait();
	const redirectTo = `${deps.siteOrigin}/admin/callback`;
	const mine =
		deps.origin !== null &&
		deps.origin === deps.siteOrigin &&
		isAdminEmail(email, deps.adminEmail);
	try {
		if (mine) await deps.auth.sendLoginLink(deps.adminEmail, redirectTo);
		else await deps.decoy.sendLoginLink(email.trim(), redirectTo);
	} catch (error) {
		console.error("admin: login link failed", error);
	}
	await floor;
	return { ok: true };
}

/** Turns the callback's code into a session, kept only for the admin. */
export async function completeLogin(
	code: string,
	{ adminEmail, auth }: Deps,
): Promise<boolean> {
	if (!/^[\w.~-]{1,512}$/.test(code)) return false;
	try {
		await auth.exchangeCode(code);
		if (isAdminEmail(await auth.currentUserEmail(), adminEmail)) return true;
		await auth.signOut();
	} catch (error) {
		console.error("admin: login callback failed", error);
	}
	return false;
}

export async function logout({
	auth,
	origin,
	siteOrigin,
}: { auth: AuthPort } & Origins): Promise<void> {
	if (!origin || origin !== siteOrigin) throw new AdminError(403);
	await auth.signOut();
}
