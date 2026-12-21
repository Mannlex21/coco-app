import { catalogSearchIds } from "./catalogSearch";
import type { Enums } from "@coco/shared/core/database.types";
import { mapProduct, mapSection } from "@coco/shared/core/mappers";
import { useState, useEffect, useCallback } from "react";
import type { Json } from "@coco/shared/core/database.types";
import { Product, Section, WeeklySchedule } from "@coco/shared/core/entities";
import { TABLES } from "@coco/shared/constants";
import {
	moveItem,
	positionChanges,
	sectionProducts,
} from "@coco/shared/core/reorder";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useSectionStore } from "@coco/shared/hooks/useSectionStore";

import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

export const useSection = () => {
	const supabase = useSupabaseContext();
	const { activeBusiness } = useAppStore();
	const searchTerm = useSectionStore((state) => state.searchTerm);
	const setSearchTerm = useSectionStore((state) => state.setSearchTerm);

	const sections = useSectionStore((state) => state.sections);
	const setSections = useSectionStore((state) => state.setSections);

	// ⚡ 1. Agrupamos todos los loadings bajo el mismo estándar
	const [loadings, setLoadings] = useState({
		fetch: true, // Para la carga de secciones
		save: false, // Guardar (crear o actualizar)
		delete: false, // Eliminar
		toggle: false, // Cambiar disponibilidad
		move: false, // Reordenar posiciones (swap o masivo)
		refresh: false, // Pull-to-refresh
	});

	const [error, setError] = useState<string | null>(null);

	// Función auxiliar para manipular los estados de carga
	const setFunctionLoading = (key: keyof typeof loadings, value: boolean) => {
		setLoadings((prev) => ({ ...prev, [key]: value }));
	};

	// 1. Obtener todas las secciones
	const fetchSections = useCallback(
		async (searchQuery: string = "") => {
			if (!activeBusiness?.id) return;

			setFunctionLoading("fetch", true);
			setError(null);

			try {
				let query = supabase
					.from(TABLES.SECTIONS)
					.select(
						`
                        id,
                        business_id,
                        name,
                        description,
                        position,
                        is_available,
                        visualization_type,
                        scroll_direction,
                        schedule,
                        created_at,
                        updated_at,
                        product_sections (
                            position,
                            products (
                                id,
                                business_id,
                                name,
                                description,
                                price,
                                image_url,
                                show_image,
                                is_available,
                                sold_out_until,
                                max_per_order,
                                stock,
                                tags,
                                compare_at_price,
                                calories,
                                kind,
                                price_type,
                                duration_minutes,
                                created_at,
                                updated_at
                            )
                        )
                    `,
					)
					.eq("business_id", activeBusiness.id)
					.order("position", { ascending: true });

				if (searchQuery.trim() !== "") {
					query = query.in("id", await catalogSearchIds(supabase, activeBusiness.id, "sections", searchQuery));
				}

				const { data, error: supabaseError } = await query;

				if (supabaseError) throw supabaseError;

				const mappedSections = (data || []).map((item: any) => {
					const rawProducts = sectionProducts(item.product_sections);

					const mappedProducts: Product[] = rawProducts
						.filter((p: any) => p !== null && p !== undefined)
						.map((p: any) => mapProduct(p, [item.id]));

					return mapSection(item, mappedProducts);
				});
				setSections(mappedSections);
			} catch (err: any) {
				console.error("Error fetching sections:", err);
				setError(friendlyMessage(err.message) || "No se pudieron cargar las secciones");
			} finally {
				setFunctionLoading("fetch", false);
			}
		},
		[supabase, activeBusiness?.id, setSections],
	);

	const getSectionById = useCallback(
		async (sectionId: string) => {
			const sectionInMemory = sections.find((s) => s.id === sectionId);
			if (sectionInMemory) return sectionInMemory;

			try {
				const { data, error: supabaseError } = await supabase
					.from(TABLES.SECTIONS)
					.select(
						`
                    id,
                    business_id,
                    name,
                    description,
                    position,
                    is_available,
                    visualization_type,
                        scroll_direction,
                    schedule,
                    created_at,
                    updated_at,
                    product_sections (
                        position,
                        products (
                            id,
                            business_id,
                            name,
                            description,
                            price,
                            image_url,
                                show_image,
                            is_available,
                            sold_out_until,
                            max_per_order,
                                stock,
                            tags,
                            compare_at_price,
                            calories,
                            kind,
                            price_type,
                            duration_minutes,
                            created_at,
                            updated_at
                        )
                    )
                `,
					)
					.eq("id", sectionId)
					.single();

				if (supabaseError) throw supabaseError;

				if (data) {
					// Mapeamos los productos igual que lo haces en fetchSections
					const rawProducts = sectionProducts(data.product_sections);

					const mappedProducts = rawProducts
						.filter((p: any) => p !== null && p !== undefined)
						.map((p: any) => mapProduct(p, [data.id]));

					return mapSection(data, mappedProducts);
				}
				return null;
			} catch (err: any) {
				console.error("Error fetching single section:", err);
				throw err;
			}
		},
		[supabase, sections],
	);

	const saveSection = async (
		sectionId?: string,
		dataToSave?: {
			name: string;
			description: string;
			isAvailable: boolean;
			visualizationType: Enums<"section_visualization_type">;
			scrollDirection: "vertical" | "horizontal";
			schedule: WeeklySchedule | null;
			productIds?: string[];
		},
		// Se avisa en cuanto la fila existe, aunque un paso posterior falle (ver useProduct).
		onCreated?: (id: string) => void,
	) => {
		if (!activeBusiness?.id || !dataToSave) return;

		setFunctionLoading("save", true);
		try {
			const {
				name,
				description,
				isAvailable,
				visualizationType,
				scrollDirection,
				schedule,
				productIds = [],
			} = dataToSave;

			let targetSectionId = sectionId;

			if (sectionId) {
				const { error: supabaseError } = await supabase
					.from(TABLES.SECTIONS)
					.update({
						name: name.trim(),
						description: description.trim(),
						is_available: isAvailable,
						visualization_type: visualizationType,
						scroll_direction: visualizationType === "grid" ? scrollDirection : "vertical",
						schedule: schedule as unknown as Json,
						updated_at: new Date().toISOString(),
					})
					.eq("id", sectionId);

				if (supabaseError) throw supabaseError;

			} else {
				const { data: lastSection } = await supabase
					.from(TABLES.SECTIONS)
					.select("position")
					.eq("business_id", activeBusiness.id)
					.order("position", { ascending: false })
					.limit(1)
					.maybeSingle();

				const nextPosition = lastSection
					? (lastSection.position ?? 0) + 1
					: 1;

				const { data: newSectionData, error: supabaseError } =
					await supabase
						.from(TABLES.SECTIONS)
						.insert({
							business_id: activeBusiness.id,
							name: name.trim(),
							description: description.trim(),
							position: nextPosition,
							is_available: isAvailable,
							visualization_type: visualizationType,
						scroll_direction: visualizationType === "grid" ? scrollDirection : "vertical",
							schedule: schedule as unknown as Json,
						})
						.select()
						.single();

				if (supabaseError) throw supabaseError;

				targetSectionId = newSectionData.id;
				onCreated?.(newSectionData.id);
			}

			// Solo se quitan y agregan los que cambiaron: borrar y recrear todo reiniciaba el orden
			// que el negocio dio a los productos de la sección.
			if (targetSectionId) {
				const { data: current, error: currentError } = await supabase
					.from("product_sections")
					.select("product_id")
					.eq("section_id", targetSectionId);
				if (currentError) throw currentError;

				const currentIds = (current ?? []).map((r) => r.product_id);
				const toRemove = currentIds.filter((id) => !productIds.includes(id));
				const toAdd = productIds.filter((id) => !currentIds.includes(id));

				if (toRemove.length > 0) {
					const { error: removeError } = await supabase
						.from("product_sections")
						.delete()
						.eq("section_id", targetSectionId)
						.in("product_id", toRemove);
					if (removeError) throw removeError;
				}
				if (toAdd.length > 0) {
					// Sin posición: la base los deja al final de la sección.
					const { error: addError } = await supabase
						.from("product_sections")
						.insert(
							toAdd.map((productId) => ({
								section_id: targetSectionId,
								product_id: productId,
							})),
						);
					if (addError) throw addError;
				}
			}

			await fetchSections(searchTerm);
			// El formulario usa el id para que los siguientes guardados actualicen, no dupliquen.
			return targetSectionId;
		} catch (err: any) {
			console.error("Error saving section with products:", err);
			setError(friendlyMessage(err.message) || "No se pudo guardar la sección");
			throw err;
		} finally {
			setFunctionLoading("save", false);
		}
	};

	const deleteSection = async (sectionId: string) => {
		setFunctionLoading("delete", true);
		try {
			const { error: supabaseError } = await supabase
				.from(TABLES.SECTIONS)
				.delete()
				.eq("id", sectionId);

			if (supabaseError) throw supabaseError;

			setSections(sections.filter((s) => s.id !== sectionId));
		} catch (err: any) {
			console.error("Error deleting section:", err);
			throw err;
		} finally {
			setFunctionLoading("delete", false);
		}
	};

	const toggleSectionAvailability = async (
		sectionId: string,
		currentStatus: boolean,
	) => {
		if (loadings.toggle) return;

		setFunctionLoading("toggle", true);
		const newStatus = !currentStatus;

		try {
			const { error: supabaseError } = await supabase
				.from(TABLES.SECTIONS)
				.update({ is_available: newStatus })
				.eq("id", sectionId);

			if (supabaseError) throw supabaseError;

			setSections(
				sections.map((s) =>
					s.id === sectionId ? { ...s, isAvailable: newStatus } : s,
				),
			);
		} catch (err: any) {
			console.error("Error toggling section availability:", err);
			throw err;
		} finally {
			setFunctionLoading("toggle", false);
		}
	};

	const updateSectionsOrder = async (updatedSections: Section[]) => {
		setFunctionLoading("move", true);
		try {
			setSections(updatedSections);

			const updates = updatedSections.map((section) => ({
				id: section.id,
				position: section.position,
				business_id: activeBusiness?.id ?? null,
				name: section.name,
			}));

			const { error } = await supabase
				.from(TABLES.SECTIONS)
				.upsert(updates, { onConflict: "id" });

			if (error) throw error;
		} catch (error) {
			console.error("Error al actualizar el orden masivo:", error);
			throw error;
		} finally {
			setFunctionLoading("move", false);
		}
	};

	const updateSectionPosition = async (
		sectionId: string,
		newPosition: number,
	) => {
		try {
			const { error } = await supabase
				.from(TABLES.SECTIONS)
				.update({ position: newPosition })
				.eq("id", sectionId);

			if (error) throw error;

			const updatedSections = sections.map((section) =>
				section.id === sectionId
					? { ...section, position: newPosition }
					: section,
			);

			setSections(updatedSections);
		} catch (error) {
			console.error(
				`Error al actualizar la posición de la sección ${sectionId}:`,
				error,
			);
			throw error;
		}
	};

	// Guarda un nuevo orden completo (botones subir/bajar y arrastre): posiciones 1..n.
	const reorderSections = async (ordered: Section[]) => {
		if (searchTerm.trim() !== "") {
			return {
				success: false,
				message: "Limpia la búsqueda para poder reordenar las secciones.",
			};
		}
		const changes = positionChanges(ordered);
		if (changes.length === 0) return { success: true };

		const previous = sections;
		setSections(ordered.map((s, i) => ({ ...s, position: i + 1 })));
		setFunctionLoading("move", true);
		try {
			const results = await Promise.all(
				changes.map((c) =>
					supabase
						.from(TABLES.SECTIONS)
						.update({ position: c.position })
						.eq("id", c.id),
				),
			);
			const failed = results.find((r) => r.error)?.error;
			if (failed) throw failed;
			return { success: true };
		} catch (error) {
			console.error("Error al reordenar las secciones:", error);
			setSections(previous);
			return {
				success: false,
				message: "No se pudo actualizar la posición en el servidor.",
			};
		} finally {
			setFunctionLoading("move", false);
		}
	};

	// Orden de los productos dentro de una sección (lo que ve el público): posiciones 1..n.
	const reorderSectionProducts = async (
		sectionId: string,
		ordered: Product[],
	) => {
		const previous = sections;
		const section = sections.find((s) => s.id === sectionId);
		if (!section) return { success: false, message: "No se encontró la sección." };

		const before = (section.products ?? []).map((p) => p.id);
		const changed = ordered.filter((p, i) => before[i] !== p.id);
		if (changed.length === 0) return { success: true };

		setSections(
			sections.map((s) => (s.id === sectionId ? { ...s, products: ordered } : s)),
		);
		setFunctionLoading("move", true);
		try {
			const results = await Promise.all(
				ordered.map((p, i) =>
					supabase
						.from("product_sections")
						.update({ position: i + 1 })
						.eq("section_id", sectionId)
						.eq("product_id", p.id),
				),
			);
			const failed = results.find((r) => r.error)?.error;
			if (failed) throw failed;
			return { success: true };
		} catch (error) {
			console.error("Error al reordenar los productos de la sección:", error);
			setSections(previous);
			return {
				success: false,
				message: "No se pudo actualizar el orden en el servidor.",
			};
		} finally {
			setFunctionLoading("move", false);
		}
	};

	const moveSection = async (
		currentSection: Section,
		direction: "up" | "down",
	) => {
		const index = sections.findIndex((s) => s.id === currentSection.id);
		if (index === -1) {
			return { success: false, message: "No se encontró la sección." };
		}
		const target = direction === "up" ? index - 1 : index + 1;
		if (target < 0 || target >= sections.length) {
			return {
				success: false,
				message:
					direction === "up"
						? "Esta sección ya está en la primera posición."
						: "Esta sección ya está en la última posición.",
			};
		}
		return reorderSections(moveItem(sections, index, target));
	};

	const onRefresh = useCallback(async () => {
		setFunctionLoading("refresh", true);
		try {
			await Promise.all([
				fetchSections(searchTerm),
				new Promise((resolve) =>
					setTimeout(() => resolve(undefined), 800),
				),
			]);
		} catch (err) {
			console.error("Error al refrescar secciones:", err);
		} finally {
			setFunctionLoading("refresh", false);
		}
	}, [fetchSections, searchTerm]);

	useEffect(() => {
		if (activeBusiness?.id) {
			fetchSections(searchTerm);
		}
	}, [activeBusiness?.id]);

	return {
		sections,
		loadings,
		error,
		onRefresh,
		getSectionById,
		saveSection,
		deleteSection,
		toggleSectionAvailability,
		refetch: fetchSections,
		updateSectionsOrder,
		updateSectionPosition,
		searchTerm,
		setSearchTerm,
		moveSection,
		reorderSections,
		reorderSectionProducts,
		fetch: fetchSections,
	};
};
