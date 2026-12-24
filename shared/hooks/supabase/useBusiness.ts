import { BUSINESS_COLUMNS } from "@coco/shared/core/businessColumns";
import { useState, useEffect, useCallback, useRef } from "react";
import { mapBusiness } from "@coco/shared/core/mappers";
import { Business } from "@coco/shared/core/entities/Business";
import { useAppStore } from "../useAppStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { TABLES } from "@coco/shared/constants";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { friendlyMessage, isNetworkError } from "@coco/shared/utils/friendlyError";
export const useBusiness = () => {
	const supabase = useSupabaseContext();
	const { user, activeBusiness, setActiveBusiness, accessMode } = useAppStore();
	const businesses = useBusinessStore((state) => state.businesses);
	const setBusinesses = useBusinessStore((state) => state.setBusinesses);
	const [loadings, setLoadings] = useState({
		fetch: true, // Para la carga inicial
		register: false, // Para crear negocio
		update: false, // Para actualizar negocio
		toggle: false, // Para abrir/cerrar negocio
		delete: false, // Para borrar negocio
		refresh: false, // Para el pull-to-refresh
	});

	const [error, setError] = useState<string | null>(null);
	// Cada instancia del hook necesita su propio canal: con el mismo nombre el servidor deja
	// vivo solo el último join y el cleanup de una pantalla cerraba el canal de las demás.
	const channelSuffix = useRef(Math.random().toString(36).slice(2, 10));

	const setFunctionLoading = (key: keyof typeof loadings, value: boolean) => {
		setLoadings((prev) => ({ ...prev, [key]: value }));
	};

	const fetchBusinesses = useCallback(async () => {
		if (!user?.id || !supabase) return;

		setFunctionLoading("fetch", true);
		setError(null);

		try {
			// Con la cuenta de dueño: mis negocios. Con la de empleado: aquellos donde tengo un vínculo activo
			// (invitaciones y suspendidos no cuentan; el horario lo aplican los permisos y la pantalla de acceso).
			const rows: any[] = [];
			if (accessMode === "owner") {
				const { data: owned, error: ownedError } = await supabase
					.from(TABLES.BUSINESSES)
					.select(BUSINESS_COLUMNS)
					.eq("ownerId", user.id);
				if (ownedError) throw ownedError;
				rows.push(...(owned ?? []));
			}
			const staffIds: string[] = [];
			if (accessMode === "staff") {
				const { data: staffLinks, error: linksError } = await supabase
					.from(TABLES.BUSINESS_STAFF)
					.select("business_id")
					.eq("user_id", user.id)
					.eq("status", "active");
				if (linksError) throw linksError;
				staffIds.push(...(staffLinks ?? []).map((l: { business_id: string }) => l.business_id));
			}
			if (staffIds.length > 0) {
				const { data: staffBusinesses, error: staffError } = await supabase
					.from(TABLES.BUSINESSES)
					.select(BUSINESS_COLUMNS)
					.in("id", staffIds);
				if (staffError) throw staffError;
				rows.push(...(staffBusinesses ?? []));
			}

			const list = rows.map(mapBusiness);
			setBusinesses(list);

			// El negocio activo sigue a la base: refleja cambios (aprobación, imágenes) y toma
			// el primero cuando se acaba de registrar el primer negocio.
			const current = useAppStore.getState().activeBusiness;
			const fresh = current && list.find((b) => b.id === current.id);
			if (fresh) setActiveBusiness(fresh);
			else if (!current && list.length > 0) setActiveBusiness(list[0]);
		} catch (err: any) {
			// Sin señal no es un fallo del código: aviso discreto en vez de la pantalla roja del modo desarrollo.
			(isNetworkError(err) ? console.warn : console.error)("Error fetching businesses:", err);
			setError(friendlyMessage(err.message) || "No se pudieron cargar los negocios");
		} finally {
			setFunctionLoading("fetch", false);
		}
	}, [supabase, user?.id, accessMode, setBusinesses, setActiveBusiness]);

	useEffect(() => {
		if (!user?.id || !supabase) return;

		fetchBusinesses();

		const channel = supabase
			.channel(`realtime:businesses:${user.id}:${channelSuffix.current}`)
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: TABLES.BUSINESSES,
					filter: `ownerId=eq.${user.id}`,
				},
				() => fetchBusinesses(),
			)
			// Mi vínculo como trabajador cambió (aceptó, lo suspendieron, lo quitaron): cambia la lista.
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: TABLES.BUSINESS_STAFF,
					filter: `user_id=eq.${user.id}`,
				},
				() => fetchBusinesses(),
			)
			.subscribe();

		return () => {
			supabase.removeChannel(channel);
		};
	}, [user?.id, supabase, fetchBusinesses]);

	const registerBusiness = async (formData: any) => {
		if (!user?.id) throw new Error("No hay usuario autenticado.");

		setFunctionLoading("register", true);
		try {
			const { data, error: supabaseError } = await supabase
				.from(TABLES.BUSINESSES)
				.insert([
					{
						...formData,
						ownerId: user.id,
						status: "pending_approval",
						plan: "free",
						isOpen: false,
						createdAt: new Date().toISOString(),
						updatedAt: new Date().toISOString(),
					},
				])
				.select(BUSINESS_COLUMNS)
				.single();

			if (supabaseError) throw supabaseError;
			await fetchBusinesses();
			return data;
		} catch (err) {
			console.error("Error en registerBusiness:", err);
			throw err;
		} finally {
			setFunctionLoading("register", false);
		}
	};

	const updateBusiness = async (businessId: string, formData: any) => {
		if (!user?.id) throw new Error("No hay usuario autenticado.");

		setFunctionLoading("update", true);
		try {
			const { data, error: supabaseError } = await supabase
				.from(TABLES.BUSINESSES)
				.update({
					...formData,
					updatedAt: new Date().toISOString(), // Actualizamos la fecha de modificación
				})
				.eq("id", businessId)
				.select(BUSINESS_COLUMNS)
				.single();

			if (supabaseError) throw supabaseError;

			// Actualizamos el estado local (Zustand) manualmente para evitar delay del realtime
			setBusinesses(
				businesses.map((b) =>
					b.id === businessId ? mapBusiness(data) : b,
				),
			);

			// Si el negocio editado es el activo, actualizamos el store global
			if (activeBusiness?.id === businessId) {
				setActiveBusiness(mapBusiness(data));
			}

			return data;
		} catch (err) {
			console.error("Error en updateBusiness:", err);
			throw err;
		} finally {
			setFunctionLoading("update", false);
		}
	};

	// Horario de atención: lo puede cambiar el dueño o un trabajador con permiso (la base valida).
	const setBusinessHours = async (
		businessId: string,
		openingHours: any,
		autoSchedule: boolean,
	) => {
		setFunctionLoading("update", true);
		try {
			const { error: supabaseError } = await supabase.rpc("business_set_hours", {
				p_business_id: businessId,
				p_opening_hours: openingHours,
				p_auto_schedule: autoSchedule,
			});
			if (supabaseError) throw supabaseError;
			await fetchBusinesses();
		} finally {
			setFunctionLoading("update", false);
		}
	};

	const toggleBusinessStatus = async (
		businessId: string,
		currentStatus: boolean,
	) => {
		if (loadings.toggle) return;

		setFunctionLoading("toggle", true);
		const newStatus = !currentStatus;

		try {
			// La base valida el permiso de abrir/cerrar (dueño o trabajador con la casilla) y lo registra.
			const { error: supabaseError } = await supabase.rpc("business_set_open", {
				p_business_id: businessId,
				p_open: newStatus,
			});

			if (supabaseError) throw supabaseError;

			setBusinesses(
				businesses.map((b) =>
					b.id === businessId ? { ...b, isOpen: newStatus } : b,
				),
			);

			if (activeBusiness?.id === businessId) {
				setActiveBusiness({
					...activeBusiness,
					isOpen: newStatus,
				});
			}
		} catch (err) {
			console.error("Error al cambiar estado:", err);
			throw err;
		} finally {
			setFunctionLoading("toggle", false);
		}
	};

	const loadActiveBusiness = useCallback(
		async (businessId?: string | null, userId?: string | null) => {
			if (!supabase || !userId) return;

			try {
				if (businessId) {
					const { data, error: supabaseError } = await supabase
						.from(TABLES.BUSINESSES)
						.select(BUSINESS_COLUMNS)
						.eq("id", businessId)
						.maybeSingle();

					if (supabaseError) throw supabaseError;

					// El negocio guardado como último activo solo vale si corresponde a la cuenta con la que se entró.
					const owned = data?.ownerId === userId;
					const mode = useAppStore.getState().accessMode;
					if (data && (mode === "owner" ? owned : !owned)) {
						setActiveBusiness(mapBusiness(data));
						return;
					}
				}
				if (useAppStore.getState().accessMode === "staff") return;

				const { data: userBusinesses, error: listError } =
					await supabase
						.from(TABLES.BUSINESSES)
						.select(BUSINESS_COLUMNS)
						.eq("ownerId", userId)
						.order("createdAt", { ascending: true })
						.limit(1);

				if (listError) throw listError;

				if (userBusinesses && userBusinesses.length > 0) {
					const firstBusiness = mapBusiness(userBusinesses[0]);
					setActiveBusiness(firstBusiness);
					await supabase
						.from("users")
						.update({ last_active_business_id: firstBusiness.id })
						.eq("id", userId);
				}
			} catch (err) {
				console.error("Error al orquestar el negocio activo:", err);
			}
		},
		[supabase, setActiveBusiness],
	);

	// Desactiva o reactiva el negocio (el servidor rechaza si hay pedidos en curso).
	const setBusinessActive = async (businessId: string, active: boolean) => {
		setFunctionLoading("delete", true);
		try {
			const { error: supabaseError } = await supabase.rpc(
				"set_business_active",
				{ p_business_id: businessId, p_active: active },
			);
			if (supabaseError) throw supabaseError;
			await fetchBusinesses();
			await loadActiveBusiness(businessId, user?.id);
		} finally {
			setFunctionLoading("delete", false);
		}
	};

	const onRefresh = useCallback(async () => {
		setFunctionLoading("refresh", true);
		try {
			await Promise.all([
				fetchBusinesses(),
				new Promise((resolve) =>
					setTimeout(() => resolve(undefined), 800),
				),
			]);
		} catch (err) {
			console.error("Error al refrescar negocios:", err);
		} finally {
			setFunctionLoading("refresh", false);
		}
	}, [fetchBusinesses]);

	return {
		businesses,
		activeBusiness,
		registerBusiness,
		updateBusiness,
		toggleBusinessStatus,
		setBusinessHours,
		onRefresh,
		setBusinessActive,
		error,
		refetch: fetchBusinesses,
		loadings,
		loadActiveBusiness,
	};
};
