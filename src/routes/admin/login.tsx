import { createFileRoute, redirect } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Button } from "../../components/ui/button";
import { getAdminSessionFn, sendLoginLinkFn } from "../../server/auth-fns";

export const Route = createFileRoute("/admin/login")({
	validateSearch: (search: Record<string, unknown>): { failed?: true } =>
		search.failed ? { failed: true } : {},
	loader: async () => {
		const session = await getAdminSessionFn();
		if (session.email) throw redirect({ to: "/admin" });
		return session;
	},
	component: Login,
});

function Login() {
	const { configured } = Route.useLoaderData();
	const { failed } = Route.useSearch();
	const [email, setEmail] = useState("");
	const [state, setState] = useState<"idle" | "busy" | "sent" | "error">(
		"idle",
	);

	if (!configured)
		return (
			<p>
				Supabase belum dikonfigurasi. Lihat{" "}
				<code>docs/setup-links-admin.md</code>.
			</p>
		);

	async function submit(event: FormEvent) {
		event.preventDefault();
		setState("busy");
		try {
			await sendLoginLinkFn({ data: { email } });
			setState("sent");
		} catch {
			setState("error");
		}
	}

	return (
		<form className="admin-card" onSubmit={submit}>
			<h1>Masuk</h1>
			{failed && state === "idle" && (
				<p className="admin-error" role="alert">
					Link masuk tidak berlaku. Minta link baru.
				</p>
			)}
			<label className="admin-field">
				Email
				<input
					className="admin-input"
					type="email"
					required
					autoComplete="email"
					value={email}
					onChange={(event) => setEmail(event.target.value)}
				/>
			</label>
			<Button type="submit" disabled={state === "busy"}>
				Kirim link masuk
			</Button>
			{state === "sent" && (
				<output>
					Jika email terdaftar, link masuk sudah dikirim. Buka di browser ini.
				</output>
			)}
			{state === "error" && (
				<p className="admin-error" role="alert">
					Gagal mengirim. Coba lagi.
				</p>
			)}
		</form>
	);
}
