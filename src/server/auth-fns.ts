import { createServerFn } from "@tanstack/react-start";

/**
 * The server functions that work without a session. Every other admin server
 * function lives in admin-fns.ts behind `adminMiddleware`.
 */

const REPLY_MS = 1500;

/** This request's Supabase auth, or `null` when the admin is not configured. */
async function context() {
	const [{ getRequest, setResponseHeader }, { appEnv }, supabase, admin] =
		await Promise.all([
			import("@tanstack/react-start/server"),
			import("./runtime"),
			import("./supabase"),
			import("./admin-auth"),
		]);
	const env = appEnv().supabase;
	if (!env) return null;
	setResponseHeader("Cache-Control", "no-store");
	const request = getRequest();
	return {
		adminEmail: env.adminEmail,
		auth: supabase.createAuthPort(env),
		decoy: () => supabase.createDecoyAuthPort(env),
		origin: request.headers.get("origin"),
		siteOrigin: admin.siteOriginOf(request),
		isAdminEmail: admin.isAdminEmail,
	};
}

const text = (value: unknown) =>
	typeof value === "string" ? value.slice(0, 512) : "";

export const getAdminSessionFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const ctx = await context();
		if (!ctx) return { configured: false, email: null };
		const email = await ctx.auth.currentUserEmail();
		return {
			configured: true,
			email: ctx.isAdminEmail(email, ctx.adminEmail) ? email : null,
		};
	},
);

/** Always `{ ok: true }`; a link is only sent to ADMIN_EMAIL. */
export const sendLoginLinkFn = createServerFn({ method: "POST" })
	.validator((data: { email: string }) => ({ email: text(data?.email) }))
	.handler(async ({ data }) => {
		const ctx = await context();
		if (!ctx) return { ok: false };
		const { requestLoginLink } = await import("./auth-flow");
		return requestLoginLink(data.email, {
			...ctx,
			decoy: ctx.decoy(),
			wait: () => new Promise((resolve) => setTimeout(resolve, REPLY_MS)),
		});
	});

/** GET: it runs in the loader of /admin/callback, where the emailed link lands. */
export const completeLoginFn = createServerFn({ method: "GET" })
	.validator((data: { code: string }) => ({ code: text(data?.code) }))
	.handler(async ({ data }) => {
		const ctx = await context();
		if (!ctx) return false;
		const { completeLogin } = await import("./auth-flow");
		return completeLogin(data.code, ctx);
	});

export const logoutFn = createServerFn({ method: "POST" }).handler(async () => {
	const ctx = await context();
	if (!ctx) return;
	const { logout } = await import("./auth-flow");
	await logout(ctx);
});
