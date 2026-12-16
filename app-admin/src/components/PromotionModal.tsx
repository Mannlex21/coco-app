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
	const fields: FormField[] = [
		...(target
			? []
			: [{ key: "audience", type: "choice" as const, label: "Para", initial: "business", required: true, options: [
					{ value: "business", label: "Negocios" },
					{ value: "driver", label: "Repartidores" },
					{ value: "all", label: "Ambos" },
				] }]),
		{ key: "percent", type: "number", label: "Descuento en la comisión (%)", initial: "100", required: true, hint: "100 = sin comisión." },
		{ key: "days", type: "number", label: "Días", initial: "30", required: true, hint: "De 1 a 365, a partir de ahora." },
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
				const ok = await run(() =>
					createPromotion({
						audience,
						percent: parseAmount(String(v.percent)),
						days: parseAmount(String(v.days)),
						note: String(v.note),
						businessId: target?.businessId,
						driverId: target?.driverId,
					}),
				);
				if (ok) {
					onClose();
					onCreated?.();
				}
			}}
		/>
	);
};
