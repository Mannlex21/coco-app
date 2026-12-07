import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { mapBusiness } from "@coco/shared/core/mappers";
import type { Business } from "@coco/shared/core/entities";

/** Negocios activos que ve el cliente (la RLS deja leer `businesses` a cualquier sesión). */
export const useBusinessDirectory = () => {
	const supabase = useSupabaseContext();
	const [businesses, setBusinesses] = useState<Business[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refetch = useCallback(async () => {
		setLoading(true);
		const { data, error: err } = await supabase
			.from("businesses")
			.select("*")
			.eq("status", "active")
			.order("isOpen", { ascending: false })
			.order("name");
		if (err) {
			console.error("Error cargando negocios:", err);
			setError("No se pudieron cargar los negocios. Revisa tu conexión.");
		} else {
			setError(null);
			setBusinesses((data ?? []).map(mapBusiness));
		}
		setLoading(false);
	}, [supabase]);

	useEffect(() => {
		refetch();
	}, [refetch]);

	return { businesses, loading, error, refetch };
};

/** Un negocio por id (detalle y carrito). */
export const useBusinessById = (businessId: string | null | undefined) => {
	const supabase = useSupabaseContext();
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

	useEffect(() => {
		refetch();
	}, [refetch]);

	return { business, loading, error, refetch };
};
