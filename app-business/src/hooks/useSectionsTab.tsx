import { useDebouncedSearch } from "@coco/shared/hooks/useDebouncedSearch";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useNavigation } from "@react-navigation/native";
import { useProduct, useSection } from "@coco/shared/hooks/supabase";
import { useContextMenu, useDialog } from "@coco/shared/providers";
import { Section } from "@coco/shared/core/entities";
import { MaterialIcons, Ionicons } from "@expo/vector-icons";
import { ContextMenuItem } from "@coco/shared/components";
import { useTheme } from "@coco/shared/hooks/useTheme";

export const useSectionsTab = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { showContextMenu } = useContextMenu();
	const canEditCatalog = usePermission("catalog_edit");
	// Traemos el hook base de Supabase que ya tenías
	const {
		sections,
		onRefresh,
		searchTerm,
		setSearchTerm,
		deleteSection,
		toggleSectionAvailability,
		reorderSections,
		fetch,
		loadings,
	} = useSection();
	const { onRefresh: fetchSections } = useProduct();

	const handleRefresh = () => {
		onRefresh();
		fetchSections();
	};
	const handleSearch = () => {
		fetch(searchTerm);
	};
	useDebouncedSearch(searchTerm, handleSearch);

	const handleClearSearch = () => {
		setSearchTerm("");
		fetch("");
	};

	const handleReorderSections = async (ordered: Section[]) => {
		const result = await reorderSections(ordered);
		if (!result.success) {
			showDialog({ title: "¡Atención!", message: result.message || "Ocurrió un error inesperado.", intent: "info" });
		}
	};

	const handleDelete = (sectionId: string, sectionName: string) => {
		showDialog({
			title: "Eliminar Sección",
			message: `¿Estás seguro de que quieres eliminar "${sectionName}"?`,
			intent: "warning",
			type: "options",
			onConfirm: async () => {
				try {
					await deleteSection(sectionId);
					showDialog({
						title: "Eliminado",
						message: "Sección borrada.",
						intent: "success",
					});
				} catch (error) {
					console.log(error);
					showDialog({
						title: "Error",
						message: "No se pudo borrar.",
						intent: "error",
					});
				}
			},
		});
	};

	const getMenuOptions = (section: Section, kind?: "product" | "service"): ContextMenuItem[] => {
		if (!section || !colors) return [];
		return [
			{
				label: section.isAvailable
					? "Pausar Sección"
					: "Activar Sección",
				icon: section.isAvailable ? (
					<Ionicons
						name="pause"
						size={20}
						color={colors.textPrimaryLight}
					/>
				) : (
					<Ionicons
						name="play"
						size={20}
						color={colors.textPrimaryLight}
					/>
				),
				onPress: () =>
					toggleSectionAvailability(section.id, section.isAvailable),
			},
			{
				label: "Editar Sección",
				icon: (
					<MaterialIcons
						name="edit"
						size={20}
						color={colors.textPrimaryLight}
					/>
				),
				onPress: () =>
					navigation.navigate("SectionForm", {
						title: "Editar Sección",
						sectionId: section.id,
						kind,
					}),
			},
			{
				label: "Eliminar Sección",
				icon: (
					<MaterialIcons
						name="delete"
						size={20}
						color={colors.error}
					/>
				),
				textColor: colors.error,
				iconBg: colors.errorLight,
				onPress: () => handleDelete(section.id, section.name),
			},
		];
	};

	const handleOpenMenu = (section: Section, kind?: "product" | "service") => {
		if (!canEditCatalog) return;

		showContextMenu(
			section?.name || "",
			getMenuOptions(section, kind),
			section?.description || "Sin descripción",
		);
	};

	// Exponemos solo lo que la vista necesita para renderizar
	return {
		sections,
		onRefresh,
		searchTerm,
		setSearchTerm,
		handleSearch,
		handleClearSearch,
		handleOpenMenu,
		handleReorderSections,
		loadings,
		handleRefresh,
	};
};
