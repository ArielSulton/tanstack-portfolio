// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EbookPage } from "./ebook-page";
import { OrderPage } from "./order-page";

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

const item = {
	id: "p1",
	title: "Ebook Fokus",
	description: "Cara fokus.",
	price: 49000,
	thumbnail: null,
};

const type = (label: RegExp, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Ebook page", () => {
	it("says Segera hadir while there is nothing to sell", () => {
		const { container } = render(
			<EbookPage items={[]} buyable={true} buy={vi.fn()} />,
		);
		expect(container.textContent).toContain("Segera hadir");
		expect(container.querySelector("form")).toBeNull();
		expect(container.querySelector("main")?.id).toBe("main-content");
	});

	it("shows a product without a form while it cannot be bought", () => {
		const { container } = render(
			<EbookPage items={[item]} buyable={false} buy={vi.fn()} />,
		);
		expect(container.textContent).toContain("Ebook Fokus");
		expect(container.textContent).toContain("Rp49.000");
		expect(screen.queryByRole("button", { name: /beli/i })).toBeNull();
		expect(container.querySelector("form")).toBeNull();
	});

	it("sends the form, with the hidden field, and goes to payment", async () => {
		const buy = vi.fn(async () => ({ payLink: "https://pay.test/1" }));
		const go = vi.fn();
		const { container } = render(
			<EbookPage items={[item]} buyable={true} buy={buy} go={go} />,
		);
		fireEvent.click(screen.getByRole("button", { name: /beli/i }));
		type(/nama/i, "Budi");
		type(/email/i, "budi@example.com");
		type(/nomor hp/i, "08123456789");
		const trap = container.querySelector<HTMLInputElement>(
			'input[name="website"]',
		);
		expect(trap?.tabIndex).toBe(-1);
		await act(async () => {
			fireEvent.submit(container.querySelector("form") as HTMLFormElement);
		});
		expect(buy).toHaveBeenCalledWith({
			productId: "p1",
			name: "Budi",
			email: "budi@example.com",
			mobile: "08123456789",
			website: "",
		});
		expect(go).toHaveBeenCalledWith("https://pay.test/1");
		expect(container.textContent).not.toMatch(/[—–]/);
	});

	it("shows why a purchase did not start", async () => {
		const buy = vi
			.fn()
			.mockResolvedValueOnce({ error: "Email tidak valid." })
			.mockRejectedValueOnce(new Error("network"));
		const go = vi.fn();
		const { container } = render(
			<EbookPage items={[item]} buyable={true} buy={buy} go={go} />,
		);
		fireEvent.click(screen.getByRole("button", { name: /beli/i }));
		const submit = () =>
			act(async () => {
				fireEvent.submit(container.querySelector("form") as HTMLFormElement);
			});
		await submit();
		expect(screen.getByRole("alert").textContent).toBe("Email tidak valid.");
		await submit();
		expect(screen.getByRole("alert").textContent).toMatch(/coba lagi/i);
		expect(go).not.toHaveBeenCalled();
	});
});

const view = {
	status: "pending" as const,
	productTitle: "Ebook Fokus",
	amount: 49000,
	payLink: "https://pay.test/1",
};

const download = () => screen.queryByRole("link", { name: /unduh/i });

describe("Order page", () => {
	it("offers payment while waiting, and no download", () => {
		render(<OrderPage order={view} token="t.s" refresh={vi.fn()} />);
		expect(
			screen.getByRole("link", { name: /bayar/i }).getAttribute("href"),
		).toBe("https://pay.test/1");
		expect(download()).toBeNull();
	});

	it("offers the download once paid", () => {
		render(
			<OrderPage
				order={{ ...view, status: "paid", payLink: null }}
				token="t.s"
				refresh={vi.fn()}
			/>,
		);
		expect(download()?.getAttribute("href")).toBe("/order/t.s/download");
		expect(screen.queryByRole("link", { name: /bayar/i })).toBeNull();
	});

	it("sends an expired order back to the shop", () => {
		const { container } = render(
			<OrderPage
				order={{ ...view, status: "expired", payLink: null }}
				token="t.s"
				refresh={vi.fn()}
			/>,
		);
		expect(container.textContent).toMatch(/kedaluwarsa/i);
		expect(download()).toBeNull();
		expect(
			screen.getByRole("link", { name: /ebook/i }).getAttribute("href"),
		).toBe("/ebook");
	});

	it("says when there is no such order", () => {
		const { container } = render(
			<OrderPage order={null} token="bad" refresh={vi.fn()} />,
		);
		expect(container.textContent).toMatch(/tidak ditemukan/i);
		expect(download()).toBeNull();
	});

	it("checks again every 10 seconds, at most 12 times, only while waiting", () => {
		vi.useFakeTimers();
		const refresh = vi.fn();
		const { rerender } = render(
			<OrderPage order={view} token="t.s" refresh={refresh} />,
		);
		act(() => vi.advanceTimersByTime(9_999));
		expect(refresh).not.toHaveBeenCalled();
		act(() => vi.advanceTimersByTime(1));
		expect(refresh).toHaveBeenCalledTimes(1);
		rerender(<OrderPage order={{ ...view }} token="t.s" refresh={refresh} />);
		act(() => vi.advanceTimersByTime(600_000));
		expect(refresh).toHaveBeenCalledTimes(12);

		cleanup();
		const settled = vi.fn();
		render(
			<OrderPage
				order={{ ...view, status: "paid" }}
				token="t.s"
				refresh={settled}
			/>,
		);
		act(() => vi.advanceTimersByTime(60_000));
		expect(settled).not.toHaveBeenCalled();
	});
});
