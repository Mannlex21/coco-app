import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { mapBusiness } from "@coco/shared/core/mappers";
import type { Business } from "@coco/shared/core/entities";
import { selectScopeKey, useAddressStore } from "@coco/shared/hooks/useAddresses";

/**
 * Negocios que ve el cliente: los calcula la base (client_directory) — activos, con catálogo y cuyo alcance incluye
 * el municipio de su dirección predeterminada. Cambiar la predeterminada (selector de dirección) recarga la lista.
 */
export const useBusinessDirectory = () => {
	const supabase = useSupabaseContext();
	const scopeKey = useAddressStore(selectScopeKey);
	const [businesses, setBusinesses] = useState<Business[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refetch = useCallback(async () => {
		setLoading(true);
		const { data, error: err } = await supabase.rpc("client_directory");
		if (err) {
			console.error("Error cargando negocios:", err);
			setError("No se pudieron cargar los negocios. Revisa tu conexión.");
		} else {
			setError(null);
			setBusinesses((data ?? []).map(mapBusiness));
		}
		setLoading(false);
	}, [supabase]);

	// Al cambiar de municipio (scopeKey) la lista es otra.
	useEffect(() => {
		refetch();
	}, [refetch, scopeKey]);

	return { businesses, loading, error, refetch };
};

/** Un negocio por id (detalle y carrito). La base solo lo deja ver si atiende el municipio de la dirección predeterminada. */
export const useBusinessById = (businessId: string | null | undefined) => {
	const supabase = useSupabaseContext();
	const scopeKey = useAddressStore(selectScopeKey);
	const [business, setBusiness] = useState<Business | null>(null);
	const [loading, setLoading] = useState(!!businessId);
	const [error, setError] = useState<string | null>(null);

	const refetch = useCallback(async () => {
		if (!businessId) {
			setBusiness(null);
			setLoading(false);
			return;
		}
		setLoading(true);
		const { data, error: err } = await supabase
			.from("businesses")
			.select("*")
			.eq("id", businessId)
			.maybeSingle();
		if (err) {
			console.error("Error cargando el negocio:", err);
			setError("No se pudo cargar el negocio. Revisa tu conexión.");
		} else {
			setError(null);
			setBusiness(data ? mapBusiness(data) : null);
		}
		setLoading(false);
	}, [supabase, businessId]);

	// Al cambiar de municipio (scopeKey) puede dejar de verse (o volver a verse).
	useEffect(() => {
		refetch();
	}, [refetch, scopeKey]);

	return { business, loading, error, refetch };
};
