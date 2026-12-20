import { useCallback } from "react";
import { toSavedCard, type Card } from "@coco/shared/components/PaySheet";
import type { CardForm } from "@coco/shared/components/CardPaymentModal";
import { useSupabaseContext } from "@coco/shared/providers";
import { useClientActions } from "@/hooks/clientOrders";
import { formatMoney } from "@/utils/orderUi";

/** Cobro con tarjeta de un pedido o mandado ya creado; el monto siempre lo pone el servidor (`mp-order-pay`). */
export const useOrderCardPayment = () => {
	const supabase = useSupabaseContext();
	const { reload } = useClientActions();

	const invoke = useCallback(
		async (orderId: string, card?: unknown) => {
			const { data, error } = await supabase.functions.invoke("mp-order-pay", { body: { orderId, card } });
			if (error) {
				const body = await error.context?.json?.().catch(() => null);
				throw new Error(body?.error ?? "No se pudo conectar con el pago. Inténtalo de nuevo.");
			}
			return data;
		},
		[supabase],
	);

	/** El formulario de la tarjeta elegida (null = una nueva). */
	const cardForm = async (orderId: string, saved: Card | null): Promise<CardForm> => {
		const { publicKey, amount, email } = await invoke(orderId);
		const title = `Pagar ${formatMoney(amount)}`;
		return saved ? { title, publicKey, amount, savedCard: toSavedCard(saved) } : { title, publicKey, amount, email };
	};

	/** «approved», «pending» (cobrado, falta anotarlo) o «refunding». Lanza si la tarjeta se rechazó. */
	const charge = async (orderId: string, card: unknown): Promise<"approved" | "pending" | "refunding"> => {
		const { status } = await invoke(orderId, card);
		await reload(orderId).catch(() => {});
		return status;
	};

	return { cardForm, charge };
};
