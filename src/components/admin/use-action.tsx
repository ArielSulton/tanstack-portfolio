import { useState } from "react";
import { Button } from "../ui/button";

/** What every admin form does: run one server call, and say how it went. */
export function useAction() {
	const [error, setError] = useState("");
	const [done, setDone] = useState(false);
	const [busy, setBusy] = useState(false);

	async function run(work: () => Promise<void>) {
		setError("");
		setDone(false);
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

	return { error, done, busy, run, setDone };
}

export function ActionStatus({
	error,
	done,
}: {
	error: string;
	done: string | false;
}) {
	return (
		<>
			{error && (
				<p className="admin-error" role="alert">
					{error}
				</p>
			)}
			{done && <output>{done}</output>}
		</>
	);
}

/** Deletes on the second click. */
export function DeleteButton({
	busy,
	onConfirm,
}: {
	busy: boolean;
	onConfirm: () => void;
}) {
	const [confirming, setConfirming] = useState(false);
	return (
		<Button
			type="button"
			variant={confirming ? "destructive" : "ghost"}
			disabled={busy}
			onBlur={() => setConfirming(false)}
			onClick={() => {
				if (!confirming) return setConfirming(true);
				onConfirm();
			}}
		>
			{confirming ? "Yakin hapus?" : "Hapus"}
		</Button>
	);
}
