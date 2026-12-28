import { catalogSearchIds } from "./catalogSearch";
import { mapProduct, mapSection } from "@coco/shared/core/mappers";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
	AttachmentKind,
	AttachmentCount,
	PriceTier,
	PriceType,
	ProductVariant,
	SaleUnit,
	Product,
	ProductKind,
	Section,
} from "@coco/shared/core/entities";
import { TABLES } from "@coco/shared/constants";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useProductStore } from "@coco/shared/hooks/useProductStore";
import { useSectionStore } from "@coco/shared/hooks/useSectionStore";
import { StorageRepository } from "../../infrastructure/supabase/StorageRepository";
import { GENERIC_UPLOAD_ERROR, ImageUploadError } from "../../infrastructure/supabase/imageRules";
import { hasNoStock, matchVariantIds } from "@coco/shared/core/productOptions";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

// Agotado por hoy y todavía vigente.
// También cuenta como agotado un producto con inventario en cero.
export const isSoldOut = (product: Product) =>
	(product.soldOutUntil !== null &&
		product.soldOutUntil.getTime() > Date.now()) ||
	hasNoStock(product);

// Borrador: producto sin sección. El cliente solo ve productos dentro de una sección,
// así que se deriva de las secciones en vez de guardar otra bandera que pueda desfasarse
// (p. ej. al borrar la última sección del producto).
export const isDraft = (product: Product) => product.sectionIds.length === 0;

export interface ProductOptionsInput {
	saleUnit: SaleUnit;
	isAlcohol: boolean;
	unitStep: number;
	priceTiers: PriceTier[];
	variantNames: string[];
	// Sin `stock` no se toca el inventario guardado.
	variants: (Omit<ProductVariant, "id" | "stock"> & { id?: string; stock?: number | null; position: number })[];
	extraImages: string[];
	leadTimeHours: number | null;
	attachmentKind: AttachmentKind | null;
	attachmentLabel: string | null;
	attachmentRequired: boolean;
	attachmentCount: AttachmentCount;
}

export const useProduct = () => {
	const supabase = useSupabaseContext();

	const storageRepository = useMemo(
		() => new StorageRepository(supabase),
		[supabase],
	);
	const searchTerm = useProductStore((state) => state.searchTerm);
	const setSearchTerm = useProductStore((state) => state.setSearchTerm);
	const { activeBusiness } = useAppStore();
	const products = useProductStore((state) => state.products);
	const setProducts = useProductStore((state) => state.setProducts);
	const sections = useSectionStore((state) => state.sections);
	const setSections = useSectionStore((state) => state.setSections);

	// ⚡ 1. Agrupamos todos los loadings. Agregué "move" y "sections".
	const [loadings, setLoadings] = useState({
		fetch: true, // Para la carga de productos
		sections: false, // Para la carga inicial de secciones
		save: false, // Guardar (crear o actualizar)
		delete: false, // Eliminar
		toggle: false, // Cambiar disponibilidad
		move: false, // Reordenar posiciones
		refresh: false, // Pull-to-refresh
	});

	const [error, setError] = useState<string | null>(null);

	// Función auxiliar para manipular los estados de carga
	const setFunctionLoading = (key: keyof typeof loadings, value: boolean) => {
		setLoadings((prev) => ({ ...prev, [key]: value }));
	};

	const fetchSectionsIfEmpty = useCallback(async () => {
		if (!activeBusiness?.id || sections.length > 0) return;

		setFunctionLoading("sections", true);
		try {
			const { data, error: supabaseError } = await supabase
				.from(TABLES.SECTIONS)
				.select("*")
				.eq("business_id", activeBusiness.id)
				.order("created_at", { ascending: true });

			if (supabaseError) throw supabaseError;

			const mappedSections: Section[] = (data || []).map((item) =>
				mapSection(item),
			);
			setSections(mappedSections);
		} catch (err) {
			console.error(
				"Error fetching fallback sections in useProduct:",
				err,
			);
		} finally {
			setFunctionLoading("sections", false);
		}
	}, [supabase, activeBusiness?.id, sections.length, setSections]);

	const fetchProducts = useCallback(
		async (searchQuery: string = "") => {
			if (!activeBusiness?.id) return;

			setFunctionLoading("fetch", true);
			setError(null);

			try {
				let query = supabase
					.from(TABLES.PRODUCTS)
					.select(
						`
                        *,
                        product_sections(section_id),
						product_variants(*),
						product_modifiers(modifier_group_id, position)
                    `,
					)
					.eq("business_id", activeBusiness.id)
					.order("created_at", { ascending: true });

				if (searchQuery.trim() !== "") {
					query = query.in("id", await catalogSearchIds(supabase, activeBusiness.id, "products", searchQuery));
				}

				const { data, error: supabaseError } = await query;

				if (supabaseError) throw supabaseError;

				const mappedProducts: Product[] = (data || []).map(
					(item: any) =>
						mapProduct(
							item,
							item.product_sections?.map(
								(ps: any) => ps.section_id,
							),
							[...(item.product_modifiers ?? [])]
								.sort((a: any, b: any) => a.position - b.position)
								.map((pm: any) => pm.modifier_group_id),
						),
				);
				setProducts(mappedProducts);
			} catch (err: any) {
				console.error("Error fetching products:", err);
				setError(friendlyMessage(err.message) || "No se pudieron cargar los productos");
			} finally {
				setFunctionLoading("fetch", false);
			}
		},
		[supabase, activeBusiness?.id, setProducts],
	);

	const getProductById = useCallback(
		// `fresh` salta la copia en memoria (justo después de guardar).
		async (productId: string, fresh = false) => {
			const productInMemory = products.find((p) => p.id === productId);
			if (productInMemory && !fresh) return productInMemory;

			try {
				const { data, error: supabaseError } = await supabase
					.from(TABLES.PRODUCTS)
					.select(
						`
                        *,
                        product_sections(section_id),
						product_variants(*),
						product_modifiers(modifier_group_id, position)
                    `,
					)
					.eq("id", productId)
					.single();

				if (supabaseError) throw supabaseError;

				if (data) {
					return mapProduct(
						data,
						data.product_sections?.map((ps: any) => ps.section_id),
						[...(data.product_modifiers ?? [])]
							.sort((a: any, b: any) => a.position - b.position)
							.map((pm: any) => pm.modifier_group_id),
					);
				}
				return null;
			} catch (err: any) {
				console.error("Error fetching single product:", err);
				throw err;
			}
		},
		[supabase, products],
	);

	const saveProduct = async (
		productId?: string,
		dataToSave?: {
			// Sin sectionIds no se tocan las secciones: el producto se agrega a ellas desde la sección.
			sectionIds?: string[];
			modifierGroupIds?: string[];
			name: string;
			description: string;
			price: number;
			showImage?: boolean; // false: no se guarda imagen
			allowNote?: boolean;
			imageUrl?: string; // Aquí puede venir un "file://..." de ImagePicker o una URL de red
			isAvailable: boolean;
			maxPerOrder: number | null;
			/** Sin valor no se toca: no cambió en el formulario. */
			stock?: number | null;
			tags: string[];
			compareAtPrice: number | null;
			calories: number | null;
			kind: ProductKind;
			priceType: PriceType;
			durationMinutes: number | null;
			options: ProductOptionsInput;
		},
		// Se avisa en cuanto la fila existe, aunque un paso posterior falle: así el formulario
		// reintenta ACTUALIZANDO ese producto en vez de crear otro.
		onCreated?: (id: string) => void,
	) => {
		if (!activeBusiness?.id || !dataToSave)
			throw new Error(
				"No se pudo guardar: Falta businessId o dataToSave",
			);

		setFunctionLoading("save", true);
		try {
			const showImage = dataToSave.showImage !== false;
			let finalImageUrl = showImage ? dataToSave.imageUrl || "" : "";

			// 🌟 1. Si viene una nueva imagen local (de ImagePicker)
			if (showImage && dataToSave?.imageUrl?.startsWith("file://")) {
				const entityFolder = "merchants"; // O la carpeta que uses para productos

				const imageResult = await storageRepository.uploadImage(
					dataToSave.imageUrl,
					entityFolder,
					activeBusiness.id, // Usamos el ID del negocio como agrupador
					["products"], // Subcarpetas
					// Nombre nuevo en cada foto: no pisa la que está en uso (ni la de un producto duplicado).
					// La anterior la borra la limpieza diaria cuando ya nadie la enlaza.
					`product-${Date.now()}`,
				);

				// Antes de tocar la fila: si la imagen no sube, el producto no se guarda con una URL rota.
				if (imageResult.error || !imageResult.url) {
					throw new ImageUploadError(imageResult.error ?? GENERIC_UPLOAD_ERROR);
				}

				finalImageUrl = imageResult.url;
			}

			// Fotos nuevas (locales) de la galería extra y de las variantes: se suben antes de guardar.
			const uploaded = new Map<string, string>();
			const publish = async (uri: string) => {
				if (!uri.startsWith("file://")) return uri;
				const done = uploaded.get(uri);
				if (done) return done;
				const result = await storageRepository.uploadImage(
					uri,
					"merchants",
					activeBusiness.id,
					["products"],
					`extra-${Date.now()}-${uploaded.size}`,
				);
				if (result.error || !result.url) throw new ImageUploadError(result.error ?? GENERIC_UPLOAD_ERROR);
				uploaded.set(uri, result.url);
				return result.url;
			};
			const { options } = dataToSave;
			const extraImages: string[] = [];
			for (const uri of showImage ? options.extraImages : []) extraImages.push(await publish(uri));
			const variants = [];
			for (const v of options.variants) {
				variants.push({ ...v, imageUrl: v.imageUrl ? await publish(v.imageUrl) : undefined });
			}

			const payload: any = {
				sale_unit: options.saleUnit,
				is_alcohol: options.isAlcohol,
				unit_step: options.unitStep,
				price_tiers: options.priceTiers,
				variant_names: options.variantNames,
				extra_images: extraImages,
				lead_time_hours: options.leadTimeHours,
				attachment_kind: options.attachmentKind,
				attachment_label: options.attachmentLabel,
				attachment_required: options.attachmentRequired,
				attachment_count: options.attachmentCount,
				business_id: activeBusiness?.id,
				name: dataToSave.name.trim(),
				description: dataToSave.description.trim(),
				price: dataToSave.price,
				image_url: finalImageUrl, // 🎯 Guardamos la URL final
				show_image: showImage,
				allow_note: dataToSave.kind === "service" ? false : dataToSave.allowNote === true,
				is_available: dataToSave.isAvailable,
				max_per_order: dataToSave.maxPerOrder,
				// Con variantes el inventario se lleva en cada una.
				stock: dataToSave.kind === "service" || variants.length ? null : dataToSave.stock,
				tags: dataToSave.tags,
				compare_at_price: dataToSave.compareAtPrice,
				calories: dataToSave.calories,
				kind: dataToSave.kind,
				price_type: dataToSave.priceType,
				duration_minutes:
					dataToSave.kind === "service" ? dataToSave.durationMinutes : null,
				updated_at: new Date().toISOString(),
			};

			let currentProductId: string | undefined = productId;

			// 2. Crear o actualizar el producto base
			if (productId) {
				const { error: supabaseError } = await supabase
					.from(TABLES.PRODUCTS)
					.update(payload)
					.eq("id", productId);

				if (supabaseError) throw supabaseError;
			} else {
				const { data, error: supabaseError } = await supabase
					.from(TABLES.PRODUCTS)
					.insert(payload)
					.select()
					.single();

				if (supabaseError) throw supabaseError;
				currentProductId = data.id;
				onCreated?.(data.id);
			}

			if (!currentProductId)
				throw new Error("No se pudo obtener el id del producto");
			const savedProductId: string = currentProductId;

			// Variantes: se quitan las que ya no están y las demás conservan su id (los carritos lo guardan).
			const { data: oldVariants, error: oldError } = await supabase
				.from("product_variants")
				.select("id, value1, value2")
				.eq("product_id", savedProductId);
			if (oldError) throw oldError;
			const rows = matchVariantIds(variants, oldVariants ?? []);
			const kept = new Set(rows.map((v) => v.id).filter(Boolean));
			const removed = (oldVariants ?? []).map((v) => v.id).filter((id) => !kept.has(id));
			if (removed.length > 0) {
				const { error: removeError } = await supabase.from("product_variants").delete().in("id", removed);
				if (removeError) throw removeError;
			}
			for (const v of rows) {
				const row = {
					product_id: savedProductId,
					value1: v.value1,
					value2: v.value2,
					price: v.price,
					stock: v.stock,
					image_url: v.imageUrl ?? null,
					is_available: v.isAvailable,
					position: v.position,
				};
				const { error: variantError } = v.id
					? await supabase.from("product_variants").update(row).eq("id", v.id)
					: await supabase.from("product_variants").insert(row);
				if (variantError) throw variantError;
			}

			if (dataToSave.sectionIds) {
				// Solo se quitan y agregan las secciones que cambiaron: borrar y recrear todo mandaba
				// el producto al final de cada sección cada vez que se editaba.
				const wantedSectionIds = Array.from(new Set(dataToSave.sectionIds ?? []));
				const { data: currentSections, error: currentError } = await supabase
					.from("product_sections")
					.select("section_id")
					.eq("product_id", savedProductId);
				if (currentError) throw currentError;

				const currentSectionIds = (currentSections ?? []).map((r) => r.section_id);
				const sectionsToRemove = currentSectionIds.filter((id) => !wantedSectionIds.includes(id));
				const sectionsToAdd = wantedSectionIds.filter((id) => !currentSectionIds.includes(id));

				if (sectionsToRemove.length > 0) {
					const { error: removeError } = await supabase
						.from("product_sections")
						.delete()
						.eq("product_id", savedProductId)
						.in("section_id", sectionsToRemove);
					if (removeError) throw removeError;
				}
				if (sectionsToAdd.length > 0) {
					// Sin posición: la base lo deja al final de cada sección.
					const { error: addError } = await supabase
						.from("product_sections")
						.insert(
							sectionsToAdd.map((secId) => ({
								product_id: savedProductId,
								section_id: secId,
							})),
						);
					if (addError) throw addError;
				}
			}

			// 3. Grupos de modificadores del producto, en el orden recibido (1..n).
			const orderedGroupIds = Array.from(new Set(dataToSave.modifierGroupIds ?? []));
			const { data: currentGroups, error: currentGroupsError } = await supabase
				.from("product_modifiers")
				.select("modifier_group_id")
				.eq("product_id", savedProductId);
			if (currentGroupsError) throw currentGroupsError;
			const groupsToRemove = (currentGroups ?? [])
				.map((r) => r.modifier_group_id)
				.filter((id) => !orderedGroupIds.includes(id));
			if (groupsToRemove.length > 0) {
				const { error: removeGroupsError } = await supabase
					.from("product_modifiers")
					.delete()
					.eq("product_id", savedProductId)
					.in("modifier_group_id", groupsToRemove);
				if (removeGroupsError) throw removeGroupsError;
			}
			if (orderedGroupIds.length > 0) {
				const { error: modError } = await supabase
					.from("product_modifiers")
					.upsert(
						orderedGroupIds.map((modifier_group_id, i) => ({
							product_id: savedProductId,
							modifier_group_id,
							position: i + 1,
						})),
						{ onConflict: "product_id,modifier_group_id" },
					);
				if (modError) throw modError;
			}

			// 4. Refrescar la lista de productos
			await fetchProducts(searchTerm);
			// El formulario usa el id para que los siguientes guardados actualicen (no dupliquen)
			// y la URL final para no volver a subir la misma foto local.
			return { id: savedProductId, imageUrl: finalImageUrl };
		} catch (err: any) {
			console.error("Error saving product:", err);
			throw err;
		} finally {
			setFunctionLoading("save", false);
		}
	};

	const deleteProduct = async (productId: string) => {
		setFunctionLoading("delete", true);
		try {
			const { error: supabaseError } = await supabase
				.from(TABLES.PRODUCTS)
				.delete()
				.eq("id", productId);

			if (supabaseError) throw supabaseError;

			setProducts(products.filter((p) => p.id !== productId));
		} catch (err: any) {
			console.error("Error deleting product:", err);
			throw err;
		} finally {
			setFunctionLoading("delete", false);
		}
	};

	const toggleProductAvailability = async (
		productId: string,
		currentStatus: boolean,
	) => {
		if (loadings.toggle) return;

		setFunctionLoading("toggle", true);
		const newStatus = !currentStatus;

		try {
			const { error: supabaseError } = await supabase
				.from(TABLES.PRODUCTS)
				.update({ is_available: newStatus })
				.eq("id", productId);

			if (supabaseError) throw supabaseError;

			setProducts(
				products.map((p) =>
					p.id === productId ? { ...p, isAvailable: newStatus } : p,
				),
			);
		} catch (err: any) {
			console.error("Error toggling product availability:", err);
			throw err;
		} finally {
			setFunctionLoading("toggle", false);
		}
	};

	// "Agotado por hoy": la base fija la hora de regreso (medianoche del negocio).
	const toggleSoldOut = async (product: Product) => {
		const soldOut = !isSoldOut(product);
		const { error: rpcError } = await supabase.rpc("set_product_sold_out", {
			p_product_id: product.id,
			p_sold_out: soldOut,
		});
		if (rpcError) throw rpcError;
		await fetchProducts(searchTerm);
	};

	const duplicateProduct = async (productId: string) => {
		const { error: rpcError } = await supabase.rpc("duplicate_product", {
			p_product_id: productId,
		});
		if (rpcError) throw rpcError;
		await fetchProducts(searchTerm);
	};

	const onRefresh = useCallback(async () => {
		setFunctionLoading("refresh", true);
		try {
			await Promise.all([
				fetchProducts(searchTerm),
				new Promise((resolve) =>
					setTimeout(() => resolve(undefined), 800),
				),
			]);
		} catch (err) {
			console.error("Error al refrescar productos:", err);
		} finally {
			setFunctionLoading("refresh", false);
		}
	}, [fetchProducts, searchTerm]);

	useEffect(() => {
		if (activeBusiness?.id) {
			fetchSectionsIfEmpty();
			fetchProducts(searchTerm);
		}
	}, [activeBusiness?.id]);

	return {
		products,
		loadings,
		error,
		onRefresh,
		getProductById,
		saveProduct,
		deleteProduct,
		toggleProductAvailability,
		toggleSoldOut,
		duplicateProduct,
		refetch: fetchProducts,
		searchTerm,
		setSearchTerm,
		fetchProducts,
	};
};
