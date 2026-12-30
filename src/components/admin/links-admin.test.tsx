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
import type { LinkRow } from "../../lib/links";
import { type LinksActions, LinksAdmin } from "./links-admin";

afterEach(cleanup);

const rows: LinkRow[] = [
	{
		id: "a",
		title: "First",
		url: "https://a.co",
		thumbnail: "/images/x.svg",
		visible: true,
	},
	{ id: "b", title: "Second", url: null, thumbnail: null, visible: false },
];

function setup() {
	const actions = {
		save: vi.fn(async () => {}),
		remove: vi.fn(async () => {}),
		move: vi.fn(async () => {}),
		upload: vi.fn(async () => "thumbs/new.png"),
		logout: vi.fn(async () => {}),
	} satisfies LinksActions;
	render(<LinksAdmin rows={rows} actions={actions} />);
	const form = (name: string) => within(screen.getByRole("form", { name }));
	return { actions, form };
}
const field = (element: HTMLElement) => element as HTMLInputElement;
const type = (element: HTMLElement, value: string) =>
	fireEvent.change(element, { target: { value } });
const image = (size: number) =>
	new File([new Uint8Array(size)], "a.png", { type: "image/png" });

describe("LinksAdmin", () => {
	it("saves the edited values of a row", async () => {
		const { actions, form } = setup();
		const first = form("Baris: First");
		type(first.getByLabelText("Judul"), "Renamed");
		type(first.getByLabelText("URL"), "");
		type(first.getByLabelText("Thumbnail"), "icon:mail");
		fireEvent.click(first.getByRole("button", { name: "Simpan" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith({
				id: "a",
				title: "Renamed",
				url: null,
				thumbnail: "icon:mail",
				visible: true,
			}),
		);
		expect((await first.findByRole("status")).textContent).toBe("Tersimpan.");
	});

	it("adds a row and clears the form", async () => {
		const { actions, form } = setup();
		const added = form("Baris baru");
		type(added.getByLabelText("Judul"), "Third");
		fireEvent.click(added.getByRole("button", { name: "Tambah" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith({
				title: "Third",
				url: null,
				thumbnail: null,
				visible: true,
			}),
		);
		await waitFor(() =>
			expect(field(added.getByLabelText("Judul")).value).toBe(""),
		);
	});

	it("keeps the typed values and shows why a save failed", async () => {
		const { actions, form } = setup();
		actions.save.mockRejectedValue(new Error("Silakan masuk dulu."));
		const first = form("Baris: First");
		type(first.getByLabelText("Judul"), "Unsaved");
		fireEvent.click(first.getByRole("button", { name: "Simpan" }));
		expect((await first.findByRole("alert")).textContent).toBe(
			"Silakan masuk dulu.",
		);
		expect(field(first.getByLabelText("Judul")).value).toBe("Unsaved");
		expect(first.queryByRole("status")).toBeNull();
	});

	it("drops the saved notice when a later action fails", async () => {
		const { actions, form } = setup();
		const first = form("Baris: First");
		fireEvent.click(first.getByRole("button", { name: "Simpan" }));
		await first.findByRole("status");
		actions.save.mockRejectedValue(new Error("Silakan masuk dulu."));
		fireEvent.click(first.getByRole("button", { name: "Simpan" }));
		await first.findByRole("alert");
		expect(first.queryByRole("status")).toBeNull();
	});

	it("hides a row in one click, without saving what is still being typed", async () => {
		const { actions, form } = setup();
		const first = form("Baris: First");
		type(first.getByLabelText("Judul"), "Half typed");
		fireEvent.click(first.getByRole("button", { name: "Sembunyikan" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith({ ...rows[0], visible: false }),
		);
		expect(actions.remove).not.toHaveBeenCalled();
		expect(field(first.getByLabelText("Judul")).value).toBe("Half typed");
	});

	it("marks a hidden row and shows it again in one click", async () => {
		const { actions, form } = setup();
		expect(form("Baris: First").queryByText("Disembunyikan")).toBeNull();
		const second = form("Baris: Second");
		expect(second.getByText("Disembunyikan")).toBeTruthy();
		fireEvent.click(second.getByRole("button", { name: "Tampilkan" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith({ ...rows[1], visible: true }),
		);
	});

	it("leaves a hidden row hidden when its other fields are saved", async () => {
		const { actions, form } = setup();
		const second = form("Baris: Second");
		expect(second.queryByRole("checkbox")).toBeNull();
		fireEvent.click(second.getByRole("button", { name: "Simpan" }));
		await waitFor(() => expect(actions.save).toHaveBeenCalledWith(rows[1]));
	});

	it("can add a row that starts out hidden", async () => {
		const { actions, form } = setup();
		const added = form("Baris baru");
		type(added.getByLabelText("Judul"), "Draft");
		fireEvent.click(added.getByLabelText("Tampilkan"));
		fireEvent.click(added.getByRole("button", { name: "Tambah" }));
		await waitFor(() =>
			expect(actions.save).toHaveBeenCalledWith(
				expect.objectContaining({ title: "Draft", visible: false }),
			),
		);
	});

	it("deletes only on the second click", async () => {
		const { actions, form } = setup();
		const first = form("Baris: First");
		fireEvent.click(first.getByRole("button", { name: "Hapus" }));
		expect(actions.remove).not.toHaveBeenCalled();
		fireEvent.click(first.getByRole("button", { name: "Yakin hapus?" }));
		await waitFor(() => expect(actions.remove).toHaveBeenCalledWith("a"));
	});

	it("moves rows, except past the ends", async () => {
		const { actions, form } = setup();
		const button = (row: string, name: string) =>
			form(row).getByRole("button", { name }) as HTMLButtonElement;
		expect(button("Baris: First", "Naik").disabled).toBe(true);
		expect(button("Baris: Second", "Turun").disabled).toBe(true);
		fireEvent.click(button("Baris: Second", "Naik"));
		await waitFor(() => expect(actions.move).toHaveBeenCalledWith("b", "up"));
	});

	it("uploads an allowed image and refuses a big one", async () => {
		const { actions, form } = setup();
		const second = form("Baris: Second");
		const input = second.getByLabelText("Unggah gambar");
		fireEvent.change(input, { target: { files: [image(1_048_577)] } });
		expect((await second.findByRole("alert")).textContent).toContain("1 MB");
		expect(actions.upload).not.toHaveBeenCalled();

		fireEvent.change(input, { target: { files: [image(10)] } });
		await waitFor(() =>
			expect(field(second.getByLabelText("Thumbnail")).value).toBe(
				"thumbs/new.png",
			),
		);
		expect(second.queryByRole("alert")).toBeNull();
	});
});
