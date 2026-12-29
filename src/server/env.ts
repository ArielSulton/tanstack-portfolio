/** The database and the admin sign-in: one group, as in masalabs. */
export type SupabaseEnv = {
	url: string;
	publishableKey: string;
	serviceRoleKey: string;
	databaseUrl: string;
	adminEmail: string;
};
export type R2Env = {
	accountId: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
};
export type ShopEnv = { siteUrl: string; orderSecret: string };
export type MayarEnv = { baseUrl: string; apiKey: string };
export type EmailEnv = { apiKey: string; from: string };
/** A group is `null`, and its feature off, unless every variable in it is set. */
export type AppEnv = {
	supabase: SupabaseEnv | null;
	r2: R2Env | null;
	shop: ShopEnv | null;
	mayar: MayarEnv | null;
	email: EmailEnv | null;
};

/** Chosen by name, never by guessing from the key. */
const MAYAR_URLS = new Map([
	["sandbox", "https://api.mayar.io/hl/v2"],
	["production", "https://api.mayar.id/hl/v2"],
]);

function group<K extends string>(
	source: Record<string, string | undefined>,
	names: Record<K, string>,
): Record<K, string> | null {
	const entries = Object.entries<string>(names).map(
		([key, name]) => [key, source[name]?.trim() ?? ""] as const,
	);
	return entries.every(([, value]) => value)
		? (Object.fromEntries(entries) as Record<K, string>)
		: null;
}

const SUPABASE_NAMES = {
	url: "SUPABASE_URL",
	publishableKey: "SUPABASE_PUBLISHABLE_KEY",
	serviceRoleKey: "SUPABASE_SERVICE_ROLE_KEY",
	databaseUrl: "DATABASE_URL",
	adminEmail: "ADMIN_EMAIL",
};

/** `null` unless all five are set; a partial setup is reported by name. */
function supabaseGroup(
	source: Record<string, string | undefined>,
	warn: (message: string) => void,
): SupabaseEnv | null {
	const values = group(source, SUPABASE_NAMES);
	if (values) return { ...values, adminEmail: values.adminEmail.toLowerCase() };
	const names = Object.values(SUPABASE_NAMES);
	const missing = names.filter((name) => !source[name]?.trim());
	if (missing.length < names.length)
		warn(`Supabase setup is incomplete. Missing: ${missing.join(", ")}.`);
	return null;
}

export function readEnv(
	source: Record<string, string | undefined>,
	warn: (message: string) => void = console.warn,
): AppEnv {
	const shop = group(source, {
		siteUrl: "SITE_URL",
		orderSecret: "ORDER_SECRET",
	});
	const mayar = group(source, {
		mode: "MAYAR_ENV",
		apiKey: "MAYAR_API_KEY",
	});
	const baseUrl = mayar && MAYAR_URLS.get(mayar.mode);
	return {
		shop:
			shop && shop.orderSecret.length >= 32
				? { ...shop, siteUrl: shop.siteUrl.replace(/\/+$/, "") }
				: null,
		mayar: mayar && baseUrl ? { baseUrl, apiKey: mayar.apiKey } : null,
		email: group(source, { apiKey: "RESEND_API_KEY", from: "EMAIL_FROM" }),
		supabase: supabaseGroup(source, warn),
		r2: group(source, {
			accountId: "R2_ACCOUNT_ID",
			accessKeyId: "R2_ACCESS_KEY_ID",
			secretAccessKey: "R2_SECRET_ACCESS_KEY",
			bucket: "R2_BUCKET",
		}),
	};
}
