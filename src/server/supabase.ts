import { createServerClient } from "@supabase/ssr";
import {
	getCookies,
	getRequest,
	setCookie,
	setResponseHeader,
} from "@tanstack/react-start/server";
import type { SupabaseEnv } from "./env";
import type { AuthPort } from "./ports";
import { check, realtime, timed } from "./supabase-shared";

/**
 * Supabase behind the ports. Server only: reached through dynamic imports, so
 * no client or key enters the browser bundle. Follows masalabs.
 */

type CookieOptions = Record<string, unknown>;
export type CookieJar = {
	getAll(): { name: string; value: string }[];
	set(name: string, value: string, options: CookieOptions): void;
	setHeader(name: string, value: string): void;
};
export type AuthOptions = {
	fetch?: typeof fetch;
	cookies?: CookieJar;
	secure?: boolean;
};

function requestCookies(): CookieJar {
	return {
		getAll: () =>
			Object.entries(getCookies()).map(([name, value]) => ({
				name,
				value: value ?? "",
			})),
		set: (name, value, options) =>
			setCookie(name, value, options as Parameters<typeof setCookie>[2]),
		setHeader: (name, value) =>
			setResponseHeader(name as Parameters<typeof setResponseHeader>[0], value),
	};
}

/** Supabase Auth for the current request, with the publishable key. */
export function createAuthPort(
	env: SupabaseEnv,
	options: AuthOptions = {},
): AuthPort {
	const jar = options.cookies ?? requestCookies();
	const secure =
		options.secure ?? new URL(getRequest().url).protocol === "https:";
	const client = createServerClient(env.url, env.publishableKey, {
		realtime,
		cookies: {
			getAll: () => jar.getAll(),
			setAll: (cookies, headers) => {
				for (const cookie of cookies)
					jar.set(cookie.name, cookie.value, cookie.options);
				for (const [name, value] of Object.entries(headers ?? {}))
					jar.setHeader(name, value);
			},
		},
		// Only the server reads the session, so scripts never need these cookies.
		cookieOptions: { httpOnly: true, secure, sameSite: "lax", path: "/" },
		global: { fetch: timed(options.fetch) },
	});
	return {
		async currentUserEmail() {
			// getUser() has Supabase validate the token; the cookie alone is not trusted.
			const { data, error } = await client.auth.getUser();
			return error ? null : (data.user?.email ?? null);
		},
		async sendLoginLink(email, redirectTo) {
			const { error } = await client.auth.signInWithOtp({
				email,
				options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
			});
			check("signInWithOtp", error);
		},
		async exchangeCode(code) {
			const { error } = await client.auth.exchangeCodeForSession(code);
			check("exchangeCodeForSession", error);
		},
		async signOut() {
			const { error } = await client.auth.signOut();
			check("signOut", error);
		},
	};
}

/**
 * The same login-link path, cookies included, whose requests never leave the
 * server: used for addresses that are not the admin's.
 */
export function createDecoyAuthPort(env: SupabaseEnv): AuthPort {
	return createAuthPort(env, { fetch: async () => Response.json({}) });
}
