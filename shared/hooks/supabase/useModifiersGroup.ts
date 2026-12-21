import { catalogSearchIds } from "./catalogSearch";
import { useState, useEffect, useCallback } from "react";
import { TABLES } from "@coco/shared/constants";
import { Modifier } from "@coco/shared/core/entities/Modifier";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useModifierStore } from "@coco/shared/hooks/useModifierStore";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

export const useModifiersGroup = () => {
	const supabase = useSupabaseContext();
	const searchTerm = useModifierStore((state) => state.searchTerm);
	const setSearchTerm = useModifierStore((state) => state.setSearchTerm);
	const { user, activeBusiness } = useAppStore();
	const modifierGroups = useModifierStore((state) => state.modifiersGroup);
	const setModifierGroups = useModifierStore(
		(state) => state.setModifiersGroup,
	);
	const [loadings, setLoadings] = useState({
		fetch: true, // Para la carga inicial o búsquedas
		save: false, // Guardar (crear o actualizar)
		delete: false, // Eliminar
		toggle: false, // Cambiar disponibilidad
		refresh: false, // Pull-to-refresh
	});

	const [error, setError] = useState<string | null>(null);

	// Función auxiliar para manipular los estados de carga de forma segura
	const setFunctionLoading = (key: keyof typeof loadings, value: boolean) => {
		setLoadings((prev) => ({ ...prev, [key]: value }));
	};

	const fetchModifierGroups = useCallback(
		async (searchQuery: string = "") => {
			if (!activeBusiness?.id) return;

			setFunctionLoading("fetch", true);
			setError(null);

			try {
				let query = supabase
					.from(TABLES.MODIFIER_GROUPS)
					.select(
						`
                        *,
                        modifier_group_options (position, modifier_options (*)),
                        product_modifiers (count)
                    `,
					)
					.eq("business_id", activeBusiness.id);

				if (searchQuery.trim() !== "") {
					query = query.in("id", await catalogSearchIds(supabase, activeBusiness.id, "modifier_groups", searchQuery));
				}

				const { data, error: supabaseError } = await query;

				if (supabaseError) throw supabaseError;

				const mappedGroups = (data || []).map((item: any) => ({
					id: item.id,
					businessId: item.business_id,
					name: item.name,
					internalName: item.internal_name,
					minSelectable: item.min_selectable,
					maxSelectable: item.max_selectable,
					isAvailable: item.is_available,
					productsCount: item.product_modifiers?.[0]?.count || 0,
					choices: [...(item.modifier_group_options || [])]
						.sort((a: any, b: any) => a.position - b.position)
						.filter((link: any) => link.modifier_options)
						.map((link: any) => ({
							id: link.modifier_options.id,
							name: link.modifier_options.name,
							extraPrice: link.modifier_options.extra_price,
							isAvailable: link.modifier_options.is_available,
							imageUrl: link.modifier_options.image_url ?? undefined,
						})),
				}));

				setModifierGroups(mappedGroups);
			} catch (err: any) {
				console.error("Error fetching modifier groups:", err);
				setError(
					friendlyMessage(err.message) || "No se pudieron cargar los modificadores",
				);
			} finally {
				setFunctionLoading("fetch", false);
			}
		},
		[supabase, activeBusiness?.id, setModifierGroups],
	);

	const getModifierGroupById = useCallback(
		async (groupId: string): Promise<any> => {
			// Siempre desde la base: los modificadores se editan en otras pantallas y la copia en memoria queda vieja.
			try {
				const { data, error: supabaseError } = await supabase
					.from(TABLES.MODIFIER_GROUPS)
					.select(
						`
                        *,
                        modifier_group_options (position, modifier_options (*))
                    `,
					)
					.eq("id", groupId)
					.single();

				if (supabaseError) throw supabaseError;

				if (data) {
					return {
						id: data.id,
						businessId: data.business_id,
						name: data.name,
						internalName: data.internal_name,
						minSelectable: data.min_selectable,
						maxSelectable: data.max_selectable,
						isAvailable: data.is_available,
						choices: [...(data.modifier_group_options || [])]
							.sort((a: any, b: any) => a.position - b.position)
							.filter((link: any) => link.modifier_options)
							.map((link: any) => ({
								id: link.modifier_options.id,
								name: link.modifier_options.name,
								extraPrice: link.modifier_options.extra_price,
								isAvailable: link.modifier_options.is_available,
								imageUrl: link.modifier_options.image_url ?? undefined,
							})) as Modifier[],
					};
				}
				return null;
			} catch (err: any) {
				console.error("Error fetching single modifier group:", err);
				throw err;
			}
		},
		[supabase],
	);

	const saveModifierGroup = async (
		groupId?: string,
		dataToSave?: {
			name: string;
			internalName?: string;
			minSelectable: number;
			maxSelectable: number;
			isAvailable: boolean;
			choices: Modifier[];
		},
		// Se avisa en cuanto la fila existe, aunque un paso posterior falle (ver useProduct).
		onCreated?: (id: string) => void,
	) => {
		if (!user?.lastActiveBusinessId || !dataToSave)
			throw new Error(
				"No se pudo guardar: Falta businessId o dataToSave",
			);

		setFunctionLoading("save", true);
		try {
			const payload: any = {
				business_id: activeBusiness?.id,
				name: dataToSave.name.trim(),
				internal_name: dataToSave.internalName?.trim() || null,
				min_selectable: dataToSave.minSelectable,
				max_selectable: dataToSave.maxSelectable,
				is_available: dataToSave.isAvailable,
				updated_at: new Date().toISOString(),
			};

			let currentGroupId: string | undefined = groupId;

			if (groupId) {
				const { error: supabaseError } = await supabase
					.from(TABLES.MODIFIER_GROUPS)
					.update(payload)
					.eq("id", groupId);

				if (supabaseError) throw supabaseError;
			} else {
				const { data, error: supabaseError } = await supabase
					.from(TABLES.MODIFIER_GROUPS)
					.insert(payload)
					.select()
					.single();

				if (supabaseError) throw supabaseError;
				currentGroupId = data.id;
				onCreated?.(data.id);
			}

			if (!currentGroupId)
				throw new Error("No se pudo obtener el id del grupo");
			const savedGroupId: string = currentGroupId;

			// Modificadores del grupo: se vinculan los ya existentes, en el orden recibido (1..n).
			const orderedIds = (dataToSave.choices ?? []).map((c) => c.id);
			const { data: currentLinks, error: linksError } = await supabase
				.from("modifier_group_options")
				.select("option_id")
				.eq("group_id", savedGroupId);
			if (linksError) throw linksError;
			const toRemove = (currentLinks ?? [])
				.map((r) => r.option_id)
				.filter((id) => !orderedIds.includes(id));
			if (toRemove.length > 0) {
				const { error: removeError } = await supabase
					.from("modifier_group_options")
					.delete()
					.eq("group_id", savedGroupId)
					.in("option_id", toRemove);
				if (removeError) throw removeError;
			}
			if (orderedIds.length > 0) {
				const { error: linkError } = await supabase
					.from("modifier_group_options")
					.upsert(
						orderedIds.map((option_id, i) => ({
							group_id: savedGroupId,
							option_id,
							position: i + 1,
						})),
						{ onConflict: "group_id,option_id" },
					);
				if (linkError) throw linkError;
			}

			await fetchModifierGroups(searchTerm);
			// El formulario usa el id para que los siguientes guardados actualicen, no dupliquen.
			return savedGroupId;
		} catch (err: any) {
			console.error("Error saving modifier group:", err);
			throw err;
		} finally {
			setFunctionLoading("save", false);
		}
	};

	const deleteModifierGroup = async (groupId: string) => {
		setFunctionLoading("delete", true);
		try {
			const { error: supabaseError } = await supabase
				.from(TABLES.MODIFIER_GROUPS)
				.delete()
				.eq("id", groupId);

			if (supabaseError) throw supabaseError;

			setModifierGroups(modifierGroups.filter((g) => g.id !== groupId));
		} catch (err: any) {
			console.error("Error deleting modifier group:", err);
			throw err;
		} finally {
			setFunctionLoading("delete", false);
		}
	};

	const toggleModifierStatus = async (
		groupId: string,
		currentStatus: boolean,
	) => {
		if (loadings.toggle) return;

		setFunctionLoading("toggle", true);
		const newStatus = !currentStatus;

		try {
			const { error: supabaseError } = await supabase
				.from(TABLES.MODIFIER_GROUPS)
				.update({ is_available: newStatus })
				.eq("id", groupId);

			if (supabaseError) throw supabaseError;

			setModifierGroups(
				modifierGroups.map((g) =>
					g.id === groupId ? { ...g, isAvailable: newStatus } : g,
				),
			);
		} catch (err: any) {
			console.error("Error toggling modifier group isAvailable:", err);
			throw err;
		} finally {
			setFunctionLoading("toggle", false);
		}
	};

	// ⚡ 2. Optimizamos onRefresh (con el delay estético y useCallback)
	const onRefresh = useCallback(async () => {
		setFunctionLoading("refresh", true);
		try {
			await Promise.all([
				fetchModifierGroups(searchTerm),
				new Promise((resolve) =>
					setTimeout(() => resolve(undefined), 800),
				),
			]);
		} catch (err) {
			console.error("Error al refrescar modificadores:", err);
		} finally {
			setFunctionLoading("refresh", false);
		}
	}, [fetchModifierGroups, searchTerm]);

	useEffect(() => {
		if (activeBusiness?.id) {
			fetchModifierGroups(searchTerm);
		}
	}, [activeBusiness?.id, fetchModifierGroups]);

	const duplicateModifierGroup = async (groupId: string) => {
		const { error: rpcError } = await supabase.rpc(
			"duplicate_modifier_group",
			{ p_group_id: groupId },
		);
		if (rpcError) throw rpcError;
		await fetchModifierGroups(searchTerm);
	};

	return {
		modifierGroups,
		loadings,
		error,
		onRefresh,
		getModifierGroupById,
		saveModifierGroup,
		deleteModifierGroup,
		toggleModifierStatus,
		duplicateModifierGroup,
		refetch: fetchModifierGroups,
		searchTerm,
		setSearchTerm,
	};
};
