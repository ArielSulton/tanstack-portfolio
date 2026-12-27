import { type FormEvent, useState } from "react";
import {
	ICON_NAMES,
	type LinkRow,
	MAX_THUMBNAIL_BYTES,
	thumbnailSrc,
	UPLOAD_TYPES,
} from "../../lib/links";
import type { LinkInput } from "../../server/admin-links";
import { Button } from "../ui/button";

export type LinksActions = {
	save(input: LinkInput): Promise<void>;
	remove(id: string): Promise<void>;
	move(id: string, direction: "up" | "down"): Promise<void>;
	/** Stores the file and returns its thumbnail key. */
	upload(file: File): Promise<string>;
	logout(): Promise<void>;
};

const empty = { title: "", url: null, thumbnail: null, visible: true };

function RowForm({
	row,
	first,
	last,
	actions,
}: {
	row?: LinkRow;
	first?: boolean;
	last?: boolean;
	actions: LinksActions;
}) {
	const [values, setValues] = useState<Omit<LinkRow, "id">>(row ?? empty);
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const preview = thumbnailSrc(values.thumbnail);
	const set = (patch: Partial<LinkRow>) => {
		setSaved(false);
		setValues((current) => ({ ...current, ...patch }));
	};

	async function run(work: () => Promise<void>) {
		setError("");
		setSaved(false);
		setBusy(true);
		try {
			await work();
		} catch (failure) {
			setError(
				failure instanceof Error ? failure.message : "Gagal. Coba lagi.",
			);
		} finally {
			setBusy(false);
		}
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		run(async () => {
			await actions.save({
				...(row && { id: row.id }),
				title: values.title,
				url: values.url || null,
				thumbnail: values.thumbnail,
				visible: values.visible,
			});
			if (row) setSaved(true);
			else setValues(empty);
		});
	}

	function upload(input: HTMLInputElement) {
		const file = input.files?.[0];
		input.value = "";
		if (!file) return;
		run(async () => {
			if (
				!Object.hasOwn(UPLOAD_TYPES, file.type) ||
				file.size > MAX_THUMBNAIL_BYTES
			)
				throw new Error(
					"Gambar harus png, jpg, webp, atau avif, maksimal 1 MB.",
				);
			set({ thumbnail: await actions.upload(file) });
		});
	}

	return (
		<form
			className="admin-card"
			aria-label={row ? `Baris: ${row.title}` : "Baris baru"}
			onSubmit={submit}
		>
			<label className="admin-field">
				Judul
				<input
					className="admin-input"
					value={values.title}
					maxLength={80}
					required
					onChange={(event) => set({ title: event.target.value })}
				/>
			</label>
			<label className="admin-field">
				URL
				<input
					className="admin-input"
					value={values.url ?? ""}
					placeholder="Kosongkan untuk menampilkan “Segera”"
					onChange={(event) => set({ url: event.target.value })}
				/>
			</label>
			<div className="admin-thumb">
				{preview && <img src={preview} alt="" width="48" height="48" />}
				<label className="admin-field">
					Thumbnail
					<select
						className="admin-select"
						value={values.thumbnail ?? ""}
						onChange={(event) => set({ thumbnail: event.target.value || null })}
					>
						<option value="">Ikon tautan</option>
						{preview && values.thumbnail && (
							<option value={values.thumbnail}>Gambar</option>
						)}
						{ICON_NAMES.map((name) => (
							<option key={name} value={`icon:${name}`}>
								Ikon {name}
							</option>
						))}
					</select>
				</label>
				<label className="admin-field">
					Unggah gambar
					<input
						className="admin-input"
						type="file"
						accept={Object.keys(UPLOAD_TYPES).join(",")}
						disabled={busy}
						onChange={(event) => upload(event.target)}
					/>
				</label>
			</div>
			<label className="admin-check">
				<input
					type="checkbox"
					checked={values.visible}
					onChange={(event) => set({ visible: event.target.checked })}
				/>
				Tampilkan
			</label>
			{error && (
				<p className="admin-error" role="alert">
					{error}
				</p>
			)}
			{saved && <output>Tersimpan.</output>}
			<div className="admin-buttons">
				<Button type="submit" disabled={busy}>
					{row ? "Simpan" : "Tambah"}
				</Button>
				{row && (
					<>
						<Button
							type="button"
							variant="outline"
							disabled={busy || first}
							onClick={() => run(() => actions.move(row.id, "up"))}
						>
							Naik
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={busy || last}
							onClick={() => run(() => actions.move(row.id, "down"))}
						>
							Turun
						</Button>
						<Button
							type="button"
							variant={confirming ? "destructive" : "ghost"}
							disabled={busy}
							onBlur={() => setConfirming(false)}
							onClick={() => {
								if (!confirming) return setConfirming(true);
								run(() => actions.remove(row.id));
							}}
						>
							{confirming ? "Yakin hapus?" : "Hapus"}
						</Button>
					</>
				)}
			</div>
		</form>
	);
}

export function LinksAdmin({
	rows,
	actions,
}: {
	rows: LinkRow[];
	actions: LinksActions;
}) {
	const [error, setError] = useState("");
	return (
		<>
			<div className="admin-head">
				<h1>Baris /links</h1>
				<a href="/links" target="_blank" rel="noreferrer">
					Lihat halaman
				</a>
				<Button
					type="button"
					variant="outline"
					onClick={() =>
						actions.logout().catch(() => setError("Gagal keluar. Coba lagi."))
					}
				>
					Keluar
				</Button>
			</div>
			{error && (
				<p className="admin-error" role="alert">
					{error}
				</p>
			)}
			{rows.map((row, index) => (
				<RowForm
					key={row.id}
					row={row}
					first={index === 0}
					last={index === rows.length - 1}
					actions={actions}
				/>
			))}
			<h2>Tambah baris</h2>
			<RowForm actions={actions} />
		</>
	);
}
