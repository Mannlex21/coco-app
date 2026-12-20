import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * true = ahora mismo no hay repartidor (propio ni independiente) en línea para enviar.
 * Se revisa cada 30 s mientras la pantalla está abierta. Sin negocio no consulta nada.
 */
export const useNoDrivers = (businessId?: string, orderId?: string) => {
	const supabase = useSupabaseContext();
	const [noneFor, setNoneFor] = useState<string | null>(null);
	useFocusEffect(
		useCallback(() => {
			if (!businessId) return;
			let alive = true;
			const check = () =>
				supabase
					.rpc("business_has_drivers", { p_business: businessId, p_order: orderId })
					.then(({ data }) => alive && setNoneFor(data === false ? businessId : null));
			check();
			const timer = setInterval(check, 30_000);
			return () => {
				alive = false;
				clearInterval(timer);
			};
		}, [supabase, businessId, orderId]),
	);
	return !!businessId && noneFor === businessId;
};
