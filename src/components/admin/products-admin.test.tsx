// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { product } from "../../server/shop-fakes";
import { type ProductsActions, ProductsAdmin } from "./products-admin";

afterEach(cleanup);

function setup() {
	const actions = {
		save: vi.fn(async () => {}),
		remove: vi.fn(async () => {}),
		uploadImage: vi.fn(async () => "thumbs/new.png"),
		uploadFile: vi.fn(
			async (file: File, _progress: (percent: number) => void) => ({
				key: "files/new.pdf",
				name: file.name,
			}),
		),
	} satisfies ProductsActions;
	render(<ProductsAdmin products={[product()]} actions={actions} />);
	const form = (name: string) => within(screen.getByRole("form", { name }));
	return { actions, form };
}
const field = (element: HTMLElement) => element as HTMLInputElement;
const type = (element: HTMLElement, value: string) =>
	fireEvent.change(element, { target: { value } });
const pdf = (size = 10) =>
	new File([new Uint8Array(size)], "isi.pdf", { type: "application/pdf" });

describe("ProductsAdmin", () => {
	it("saves the edited price and publishing, keeping the file", async () => {
		const { actions, form } = setup();
		const first = form("Produk: Ebook");
		expect(first.getByText(/ebook\.pdf/)).toBeTruthy();
		type(first.getByLabelText("Harga (rupiah)"), "59000");
		fireEvent.click(first.getByLabelText("Terbit"));
		fireEvent.click(first.getByRole("button", { name: "Simpan" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith({
				id: product().id,
				kind: "ebook",
				title: "Ebook",
				description: "Isi",
				price: 59000,
				thumbnail: null,
				file: null,
				published: false,
			}),
		);
		expect((await first.findByRole("status")).textContent).toBe("Tersimpan.");
	});

	it("adds a product with an uploaded file, showing progress", async () => {
		const { actions, form } = setup();
		let finish = () => {};
		actions.uploadFile.mockImplementation(async (file, progress) => {
			progress(40);
			await new Promise<void>((resolve) => {
				finish = resolve;
			});
			return { key: "files/new.pdf", name: file.name };
		});
		const added = form("Produk baru");
		type(added.getByLabelText("Judul"), "Planner");
		type(added.getByLabelText("Harga (rupiah)"), "25000");
		fireEvent.change(added.getByLabelText("File produk"), {
			target: { files: [pdf()] },
		});
		expect(await added.findByText("Mengunggah 40%")).toBeTruthy();
		expect(field(added.getByRole("button", { name: "Tambah" })).disabled).toBe(
			true,
		);
		finish();
		await added.findByText(/File baru: isi\.pdf/);
		expect(added.queryByText(/Mengunggah/)).toBeNull();
		fireEvent.click(added.getByRole("button", { name: "Tambah" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith({
				kind: "ebook",
				title: "Planner",
				description: "",
				price: 25000,
				thumbnail: null,
				file: { key: "files/new.pdf", name: "isi.pdf" },
				published: false,
			}),
		);
		await waitFor(() =>
			expect(field(added.getByLabelText("Judul")).value).toBe(""),
		);
		expect(added.queryByText(/File baru/)).toBeNull();
	});

	it("refuses a file of another kind before uploading it", async () => {
		const { actions, form } = setup();
		const added = form("Produk baru");
		fireEvent.change(added.getByLabelText("File produk"), {
			target: { files: [new File(["x"], "a.exe")] },
		});
		expect((await added.findByRole("alert")).textContent).toContain("100 MB");
		expect(actions.uploadFile).not.toHaveBeenCalled();
	});

	it("uploads a thumbnail and shows why a save failed", async () => {
		const { actions, form } = setup();
		const first = form("Produk: Ebook");
		fireEvent.change(first.getByLabelText("Unggah gambar"), {
			target: {
				files: [new File(["x"], "a.png", { type: "image/png" })],
			},
		});
		await waitFor(() => expect(actions.uploadImage).toHaveBeenCalled());
		actions.save.mockRejectedValue(new Error("Silakan masuk dulu."));
		fireEvent.click(first.getByRole("button", { name: "Simpan" }));
		expect((await first.findByRole("alert")).textContent).toBe(
			"Silakan masuk dulu.",
		);
		expect(actions.save).toHaveBeenCalledWith(
			expect.objectContaining({ thumbnail: "thumbs/new.png" }),
		);
	});

	it("deletes only on the second click", async () => {
		const { actions, form } = setup();
		const first = form("Produk: Ebook");
		fireEvent.click(first.getByRole("button", { name: "Hapus" }));
		expect(actions.remove).not.toHaveBeenCalled();
		fireEvent.click(first.getByRole("button", { name: "Yakin hapus?" }));
		await waitFor(() =>
			expect(actions.remove).toHaveBeenCalledWith(product().id),
		);
	});
});
