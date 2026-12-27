import { type FormEvent, useState } from "react";
import {
	MAX_THUMBNAIL_BYTES,
	thumbnailSrc,
	UPLOAD_TYPES,
} from "../../lib/links";
import {
	FILE_TYPES,
	MAX_FILE_BYTES,
	MAX_PRICE,
	type Product,
	type ProductKind,
} from "../../lib/shop";
import type { ProductInput } from "../../server/admin-products";
import { Button } from "../ui/button";
import { ActionStatus, DeleteButton, useAction } from "./use-action";

export type ProductsActions = {
	save(input: ProductInput): Promise<void>;
	remove(id: string): Promise<void>;
	/** Stores the image and returns its thumbnail key. */
	uploadImage(file: File): Promise<string>;
	/** Stores the product file, reporting percent done. */
	uploadFile(
		file: File,
		progress: (percent: number) => void,
	): Promise<{ key: string; name: string }>;
};

const empty = {
	kind: "ebook" as ProductKind,
	title: "",
	description: "",
	price: "",
	thumbnail: null as string | null,
	published: false,
};

const extensions = Object.keys(FILE_TYPES).map((name) => `.${name}`);

function ProductForm({
	product,
	actions,
}: {
	product?: Product;
	actions: ProductsActions;
}) {
	const [values, setValues] = useState(
		product
			? {
					kind: product.kind,
					title: product.title,
					description: product.description,
					price: String(product.price),
					thumbnail: product.thumbnail,
					published: product.published,
				}
			: empty,
	);
	const [file, setFile] = useState<ProductInput["file"]>(null);
	const [progress, setProgress] = useState<number | null>(null);
	const { error, done, busy, run, setDone } = useAction();
	const preview = thumbnailSrc(values.thumbnail);
	const set = (patch: Partial<typeof empty>) => {
		setDone(false);
		setValues((current) => ({ ...current, ...patch }));
	};

	function submit(event: FormEvent) {
		event.preventDefault();
		run(async () => {
			await actions.save({
				...(product && { id: product.id }),
				...values,
				price: Number(values.price || 0),
				file,
			});
			setFile(null);
			if (product) setDone(true);
			else setValues(empty);
		});
	}

	function pick(input: HTMLInputElement, work: (file: File) => Promise<void>) {
		const picked = input.files?.[0];
		input.value = "";
		if (picked) run(() => work(picked));
	}

	async function uploadImage(image: File) {
		if (
			!Object.hasOwn(UPLOAD_TYPES, image.type) ||
			image.size > MAX_THUMBNAIL_BYTES
		)
			throw new Error("Gambar harus png, jpg, webp, atau avif, maksimal 1 MB.");
		set({ thumbnail: await actions.uploadImage(image) });
	}

	async function uploadFile(picked: File) {
		const name = picked.name.toLowerCase();
		if (
			!extensions.some((extension) => name.endsWith(extension)) ||
			picked.size > MAX_FILE_BYTES
		)
			throw new Error("File harus pdf, epub, xlsx, atau zip, maksimal 100 MB.");
		setProgress(0);
		try {
			setFile(await actions.uploadFile(picked, setProgress));
		} finally {
			setProgress(null);
		}
	}

	return (
		<form
			className="admin-card"
			aria-label={product ? `Produk: ${product.title}` : "Produk baru"}
			onSubmit={submit}
		>
			<label className="admin-field">
				Judul
				<input
					className="admin-input"
					value={values.title}
					maxLength={120}
					required
					onChange={(event) => set({ title: event.target.value })}
				/>
			</label>
			<label className="admin-field">
				Jenis
				<select
					className="admin-select"
					value={values.kind}
					onChange={(event) => set({ kind: event.target.value as ProductKind })}
				>
					<option value="ebook">Ebook</option>
					<option value="excel">Excel (belum tampil di toko)</option>
				</select>
			</label>
			<label className="admin-field">
				Deskripsi
				<textarea
					className="admin-input admin-textarea"
					value={values.description}
					maxLength={2000}
					rows={4}
					onChange={(event) => set({ description: event.target.value })}
				/>
			</label>
			<label className="admin-field">
				Harga (rupiah)
				<input
					className="admin-input"
					type="number"
					min={0}
					max={MAX_PRICE}
					step={1}
					value={values.price}
					onChange={(event) => set({ price: event.target.value })}
				/>
			</label>
			<div className="admin-thumb">
				{preview && <img src={preview} alt="" width="48" height="48" />}
				<label className="admin-field">
					Unggah gambar
					<input
						className="admin-input"
						type="file"
						accept={Object.keys(UPLOAD_TYPES).join(",")}
						disabled={busy}
						onChange={(event) => pick(event.target, uploadImage)}
					/>
				</label>
				{preview && (
					<Button
						type="button"
						variant="ghost"
						onClick={() => set({ thumbnail: null })}
					>
						Hapus gambar
					</Button>
				)}
			</div>
			<label className="admin-field">
				File produk
				<input
					className="admin-input"
					type="file"
					accept={extensions.join(",")}
					disabled={busy}
					onChange={(event) => pick(event.target, uploadFile)}
				/>
			</label>
			{progress !== null && <p>Mengunggah {progress}%</p>}
			{file ? (
				<p>File baru: {file.name}. Simpan untuk memakainya.</p>
			) : (
				product?.fileName && (
					<p>
						File: {product.fileName} (
						{((product.fileSize ?? 0) / 1_048_576).toFixed(1)} MB)
					</p>
				)
			)}
			<label className="admin-check">
				<input
					type="checkbox"
					checked={values.published}
					onChange={(event) => set({ published: event.target.checked })}
				/>
				Terbit
			</label>
			<ActionStatus error={error} done={done && "Tersimpan."} />
			<div className="admin-buttons">
				<Button type="submit" disabled={busy}>
					{product ? "Simpan" : "Tambah"}
				</Button>
				{product && (
					<DeleteButton
						busy={busy}
						onConfirm={() => run(() => actions.remove(product.id))}
					/>
				)}
			</div>
		</form>
	);
}

export function ProductsAdmin({
	products,
	actions,
}: {
	products: Product[];
	actions: ProductsActions;
}) {
	return (
		<>
			<div className="admin-head">
				<h1>Produk</h1>
				<a href="/ebook" target="_blank" rel="noreferrer">
					Lihat toko
				</a>
			</div>
			<p>
				Produk terbit perlu file dan harga di atas 0. Biaya pembayaran Mayar
				dipotong dari harga.
			</p>
			{products.map((product) => (
				<ProductForm key={product.id} product={product} actions={actions} />
			))}
			<h2>Tambah produk</h2>
			<ProductForm actions={actions} />
		</>
	);
}
