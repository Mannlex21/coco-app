import type { ErrandPayment } from "@coco/shared/core/entities";

export const ERRAND_PAYMENT_LABELS: Record<ErrandPayment, { title: string; hint: string }> = {
	driver_advances: {
		title: "El repartidor lo adelanta",
		hint: "Pone el dinero de su bolsa y tú le pagas todo al recibir.",
	},
	driver_picks_up: {
		title: "Pasa por el dinero contigo",
		hint: "Antes de hacer el mandado pasa a recoger el dinero contigo.",
	},
};
