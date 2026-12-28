import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/** Tarjeta de sellos del cliente en un negocio, como la arma la base (my_stamp_cards). */
export interface StampCardInfo {
	businessId: string;
	businessName: string;
	logoUrl: string | null;
	/** El negocio sigue dando sellos. */
	active: boolean;
	stamps: number;
	required: number;
	minPurchase: number;
	/** Lo que se gana al llenar la tarjeta actual. */
	rewardLabel: string;
	/** Premios ganados sin usar. */
	rewards: number;
	/** El que se usa primero. */
	reward: { label: string; productId: string | null; amount: number; expiresAt: string | null } | null;
}

/**
 * Tarjetas del cliente; con `businessId`, solo la de ese negocio. `businessId` null = no consultar.
 * `cards` es null mientras carga.
 */
export const useStampCards = (businessId?: string | null) => {
	const supabase = useSupabaseContext();
	const [result, setResult] = useState<{ key: string; cards: StampCardInfo[] } | null>(null);
	const [error, setError] = useState(false);
	const key = businessId === undefined ? "all" : (businessId ?? "none");

	const reload = useCallback(async () => {
		if (businessId === null) return;
		const { data, error } = await supabase.rpc("my_stamp_cards", businessId ? { p_business: businessId } : {});
		setError(!!error);
		// La tarjeta es un extra: si falla, la pantalla sigue sirviendo sin ella.
		if (error) return console.error("Error cargando tarjetas de sellos:", error);
		setResult({ key: businessId ?? "all", cards: (data ?? []) as unknown as StampCardInfo[] });
	}, [supabase, businessId]);

	useEffect(() => {
		reload();
	}, [reload]);

	return { cards: result?.key === key ? result.cards : null, error, reload };
};
