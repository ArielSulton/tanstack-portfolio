export type SupabaseEnv = {
	url: string;
	publishableKey: string;
	secretKey: string;
	adminEmail: string;
};
export type R2Env = {
	accountId: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
};
/** A group is `null`, and its feature off, unless every variable in it is set. */
export type AppEnv = { supabase: SupabaseEnv | null; r2: R2Env | null };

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

export function readEnv(source: Record<string, string | undefined>): AppEnv {
	return {
		supabase: group(source, {
			url: "SUPABASE_URL",
			publishableKey: "SUPABASE_PUBLISHABLE_KEY",
			secretKey: "SUPABASE_SECRET_KEY",
			adminEmail: "ADMIN_EMAIL",
		}),
		r2: group(source, {
			accountId: "R2_ACCOUNT_ID",
			accessKeyId: "R2_ACCESS_KEY_ID",
			secretAccessKey: "R2_SECRET_ACCESS_KEY",
			bucket: "R2_BUCKET",
		}),
	};
}
