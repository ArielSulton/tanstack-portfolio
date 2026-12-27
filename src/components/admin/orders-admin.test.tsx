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
import {
	type AdminOrder,
	type OrdersActions,
	OrdersAdmin,
} from "./orders-admin";

afterEach(cleanup);

const order = (patch: Partial<AdminOrder> & { id: string }): AdminOrder => ({
	productId: "p",
	productTitle: "Ebook",
	buyerName: "Budi",
	buyerEmail: "budi@example.com",
	buyerMobile: "08123456789",
	amount: 49000,
	status: "pending",
	invoiceId: "inv",
	payLink: null,
	createdAt: "2026-12-28T10:00:00.000Z",
	paidAt: null,
	emailSentAt: null,
	checkedAt: null,
	orderUrl: null,
	...patch,
});

function setup(orders: AdminOrder[]) {
	const actions = {
		recheck: vi.fn(async () => {}),
		resend: vi.fn(async () => {}),
	} satisfies OrdersActions;
	render(<OrdersAdmin orders={orders} actions={actions} />);
	const row = (name: string) =>
		within(screen.getByRole("article", { name: new RegExp(name) }));
	return { actions, row };
}

describe("OrdersAdmin", () => {
	it("says when there are no orders", () => {
		setup([]);
		expect(screen.getByText("Belum ada pesanan.")).toBeTruthy();
	});

	it("shows status and offers recheck or resend accordingly", async () => {
		const { actions, row } = setup([
			order({ id: "a", buyerName: "Ani" }),
			order({
				id: "b",
				buyerName: "Beni",
				status: "paid",
				emailSentAt: "2026-12-28T10:01:00.000Z",
			}),
			order({ id: "c", buyerName: "Cici", status: "expired" }),
		]);
		const ani = row("Ani");
		expect(ani.getByText("Menunggu")).toBeTruthy();
		expect(ani.getByText(/Rp49\.000/)).toBeTruthy();
		expect(ani.queryByRole("button", { name: "Kirim ulang email" })).toBeNull();
		fireEvent.click(ani.getByRole("button", { name: "Cek pembayaran" }));
		await waitFor(() => expect(actions.recheck).toHaveBeenCalledWith("a"));

		const beni = row("Beni");
		expect(beni.getByText("Dibayar")).toBeTruthy();
		expect(beni.getByText(/Email terkirim/)).toBeTruthy();
		expect(beni.queryByRole("button", { name: "Cek pembayaran" })).toBeNull();
		fireEvent.click(beni.getByRole("button", { name: "Kirim ulang email" }));
		await waitFor(() => expect(actions.resend).toHaveBeenCalledWith("b"));

		expect(row("Cici").getByText("Kedaluwarsa")).toBeTruthy();
		expect(
			row("Cici").getByRole("button", { name: "Cek pembayaran" }),
		).toBeTruthy();
	});

	it("shows the order link to send to a buyer", () => {
		const { row } = setup([
			order({
				id: "a",
				status: "paid",
				orderUrl: "https://site.test/order/a.sig",
			}),
		]);
		expect(
			(row("Budi").getByLabelText("Link pesanan") as HTMLInputElement).value,
		).toBe("https://site.test/order/a.sig");
	});

	it("shows why an action failed", async () => {
		const { actions, row } = setup([order({ id: "a" })]);
		actions.recheck.mockRejectedValue(new Error("Mayar tidak menjawab."));
		fireEvent.click(
			row("Budi").getByRole("button", { name: "Cek pembayaran" }),
		);
		expect((await row("Budi").findByRole("alert")).textContent).toBe(
			"Mayar tidak menjawab.",
		);
	});
});
