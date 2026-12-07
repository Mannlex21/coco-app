import { useCallback, useState } from "react";
import { useDialog } from "@coco/shared/providers";

/**
 * Ejecuta una acción de administración: bloquea doble toque, muestra el error de la base
 * (que ya viene en español) y avisa al terminar. Devuelve true si salió bien.
 */
export function useRunAction() {
	const { showDialog } = useDialog();
	const [busy, setBusy] = useState(false);

	const run = useCallback(
		async (action: () => Promise<unknown>, successMessage?: string) => {
			if (busy) return false;
			setBusy(true);
			try {
				await action();
				if (successMessage) {
					showDialog({ title: "Listo", message: successMessage, intent: "success" });
				}
				return true;
			} catch (e) {
				showDialog({
					title: "No se pudo completar",
					message: e instanceof Error ? e.message : "Inténtalo de nuevo.",
					intent: "error",
				});
				return false;
			} finally {
				setBusy(false);
			}
		},
		[busy, showDialog],
	);

	/** Pregunta antes de ejecutar (acciones que cambian el estado de una cuenta o negocio). */
	const confirm = useCallback(
		(opts: {
			title: string;
			message: string;
			confirmText?: string;
			intent?: "primary" | "warning" | "error";
			action: () => Promise<unknown>;
			successMessage?: string;
			onDone?: () => void;
		}) =>
			showDialog({
				title: opts.title,
				message: opts.message,
				type: "options",
				confirmText: opts.confirmText ?? "Confirmar",
				intent: opts.intent ?? "primary",
				onConfirm: () => {
					run(opts.action, opts.successMessage).then((ok) => ok && opts.onDone?.());
				},
			}),
		[run, showDialog],
	);

	return { busy, run, confirm };
}
