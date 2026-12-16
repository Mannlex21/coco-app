import React from "react";
import { createPromotion, type PromotionAudience } from "@/api/admin";
import { FormModal, type FormField } from "@/components/FormModal";
import { useRunAction } from "@/hooks/useRunAction";
import { parseAmount } from "@/utils/format";

interface Props {
	visible: boolean;
	/** Promoción para un solo negocio o repartidor; sin destino se elige a quién va. */
	target?: { businessId?: string; driverId?: string; name: string };
	onClose: () => void;
	onCreated?: () => void;
}

export const PromotionModal = ({ visible, target, onClose, onCreated }: Props) => {
	const { busy, run } = useRunAction();
	// "en-CA" escribe AAAA-MM-DD.
	const isoDay = (offset: number) =>
		new Date(Date.now() + offset * 86_400_000).toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });
	const fields: FormField[] = [
		...(target
			? []
			: [{ key: "audience", type: "choice" as const, label: "Para", initial: "business", required: true, options: [
					{ value: "business", label: "Negocios" },
					{ value: "driver", label: "Repartidores" },
					{ value: "all", label: "Ambos" },
				] }]),
		{ key: "percent", type: "number", label: "Descuento en la comisión (%)", initial: "100", required: true, hint: "100 = sin comisión." },
		{ key: "starts", type: "text", label: "Empieza", initial: isoDay(0), required: true, maxLength: 10, hint: "AAAA-MM-DD" },
		{ key: "ends", type: "text", label: "Termina", initial: isoDay(30), required: true, maxLength: 10, hint: "AAAA-MM-DD, ese día todavía aplica." },
		{ key: "note", type: "text", label: "Nota (opcional)", maxLength: 200 },
	];

	return (
		<FormModal
			visible={visible}
			title="Nueva promoción"
			message={target ? `Solo para ${target.name}. Si hay varias, se aplica la mejor.` : "Las promociones no se suman: se aplica la mejor."}
			confirmText="Crear"
			loading={busy}
			fields={fields}
			onClose={onClose}
			onSubmit={async (v) => {
				const audience = target ? (target.driverId ? "driver" : "business") : (v.audience as PromotionAudience);
				const ok = await run(async () => {
					const [starts, ends] = [String(v.starts).trim(), String(v.ends).trim()];
					if (![starts, ends].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new Error("Escribe las fechas como AAAA-MM-DD.");
					await createPromotion({
						audience,
						percent: parseAmount(String(v.percent)),
						starts,
						ends,
						note: String(v.note),
						businessId: target?.businessId,
						driverId: target?.driverId,
					});
				});
				if (ok) {
					onClose();
					onCreated?.();
				}
			}}
		/>
	);
};
