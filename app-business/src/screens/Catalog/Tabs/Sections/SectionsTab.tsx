import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTabBarClearance, FAB_CLEARANCE } from "@coco/shared/hooks/useTabBarClearance";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import {
	StyleSheet,
	RefreshControl,
	TouchableOpacity,
	View,
	ActivityIndicator,
	ScrollView,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { Text } from "@coco/shared/components/Typography";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { useContextMenu } from "@coco/shared/providers";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { countOf } from "@coco/shared/utils/plural";
import { catalogStage } from "@coco/shared/core/catalogStage";
import { CatalogSteps, openGuide } from "@/screens/Catalog/components/CatalogHelp";
import { DragHandle, useDragReorder } from "@/screens/Catalog/components/DragReorder";
import { useCatalogProducts } from "@/hooks/useCatalogProducts";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { useSectionsTab } from "@/hooks/useSectionsTab";
import { SectionItem } from "@/screens/Catalog/Tabs/Sections/components/SectionItem";
import {
	AlphabeticalList,
	FilterButton,
	FloatingButton,
	SearchInput,
	EmptyState,
	activeFilterCount,
	type FilterGroup,
	type FilterValues,
} from "@coco/shared/components";

export const SectionsTab = ({ kind, onPreview }: { kind: "product" | "service"; onPreview: () => void }) => {
	const canEditCatalog = usePermission("catalog_edit");
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const tabClearance = useTabBarClearance(FAB_CLEARANCE);

	const {
		sections: allSections,

		handleRefresh,
		searchTerm,
		setSearchTerm,
		handleSearch,
		handleClearSearch,
		handleOpenMenu,
		handleReorderSections,
		loadings,
	} = useSectionsTab();

	const [filters, setFilters] = useState<FilterValues>({});
	const filterGroups: FilterGroup[] = [
		{
			key: "sort",
			title: "Ordenar por",
			defaultValue: "order",
			options: [
				{ value: "order", label: "Mi orden" },
				{ value: "abc", label: "A–Z" },
			],
		},
		{ key: "availability", title: "Disponibilidad", options: [{ value: "available", label: "Disponibles" }, { value: "paused", label: "Pausadas" }] },
		{ key: "view", title: "Vista", options: [{ value: "list", label: "Lista" }, { value: "grid", label: "Cuadrícula" }] },
		{ key: "products", title: "Productos", options: [{ value: "with", label: "Con productos" }, { value: "empty", label: "Vacías" }] },
	];
	// Cada catálogo ve sus secciones con lo suyo; una vacía aún no es de ninguno y sale en los dos.
	const sections = useMemo(
		() =>
			allSections
				.filter((s) => s.products.length === 0 || s.products.some((p) => p.kind === kind))
				.map((s) => ({ ...s, products: s.products.filter((p) => p.kind === kind) })),
		[allSections, kind],
	);
	const byAbc = filters.sort === "abc";
	const visible = useMemo(
		() =>
			sections.filter(
				(s) =>
					(!filters.availability || (filters.availability === "available") === s.isAvailable) &&
					(!filters.view || s.visualizationType === filters.view) &&
					(!filters.products || (filters.products === "with") === (s.products.length > 0)),
			),
		[sections, filters],
	);
	// Reordenar solo tienen sentido con todas las secciones a la vista y en el orden del cliente.
	const filtering = searchTerm.trim().length > 0 || !!(filters.availability || filters.view || filters.products);
	const canReorder = canEditCatalog && sections.length > 1 && !filtering;
	const openMenu = (section: any) => handleOpenMenu(section, kind);

	const isTablet = useIsTablet();
	const columns = isTablet ? 2 : 1;
	// Los ≡ solo con la lista en el orden del cliente y sin filtros.
	const canDrag = canReorder && !byAbc;
	const drag = useDragReorder(visible.map((s) => s.id), columns, (ids) => {
		// Con dos catálogos se ven solo unas: se reacomodan en sus lugares y las demás no se mueven.
		const shown = new Set(ids);
		const queue = ids.map((id) => allSections.find((s) => s.id === id)!);
		handleReorderSections(allSections.map((s) => (shown.has(s.id) ? queue.shift()! : s)));
	});
	const { showContextMenu } = useContextMenu();
	const business = useAppStore((s) => s.activeBusiness);
	const examples = examplesFor(business?.category, kind);
	const noun = kind === "service" ? "servicio" : "producto";

	// Qué productos ve el cliente: los que están en alguna sección.
	const { products, reload } = useCatalogProducts(kind);
	const inSections = useMemo(() => new Set(sections.flatMap((s) => s.products.map((p) => p.id))), [sections]);
	const hidden = (products ?? []).filter((p) => !inSections.has(p.id));
	// Con una búsqueda la lista de secciones está recortada y no sirve para saber qué falta.
	const stage = !canEditCatalog || !products || loadings.fetch || searchTerm.trim() ? null : catalogStage(products.length, hidden.length, sections.length);
	const pending = stage !== null && stage !== "done";

	// «Listo» sale solo cuando se completa estando aquí, no cada vez que se entra.
	const wasPending = useRef(false);
	const [justDone, setJustDone] = useState(false);
	useEffect(() => {
		if (pending) wasPending.current = true;
		else if (stage === "done" && wasPending.current) {
			wasPending.current = false;
			setJustDone(true);
		}
	}, [pending, stage]);

	const goToSection = (params: object) => navigation.navigate("SectionForm", { kind, ...params });
	const newProduct = () =>
		navigation.navigate("ProductForm", { title: kind === "service" ? "Nuevo Servicio" : "Nuevo Producto", kind });
	const newSection = () => goToSection({ title: "Nueva Sección", preselect: hidden });
	const fillSection = (section: any) => goToSection({ title: "Editar Sección", sectionId: section.id, preselect: hidden });
	const placeHidden = () => {
		if (sections.length === 0) return newSection();
		if (sections.length === 1) return fillSection(sections[0]);
		showContextMenu(
			"¿En cuál sección?",
			sections.map((section) => ({
				label: section.name,
				icon: <Ionicons name="folder-open-outline" size={20} color={colors.textPrimaryLight} />,
				onPress: () => fillSection(section),
			})),
		);
	};

	const steps = pending && (
		<View style={styles.guide}>
			<Text style={[styles.guideTitle, { color: colors.textPrimaryLight }]}>Arma tu catálogo en 3 pasos</Text>
			<CatalogSteps
				done={stage}
				steps={[
					[`Crea un ${noun}`, stage > 0 ? `Ya tienes ${countOf(products!.length, noun)}.` : "Nombre, foto y precio."],
					["Crea una sección", `Por ejemplo: ${examples.section.split(",")[0]}.`],
					[`Pon el ${noun} en la sección`, "Con eso ya lo ven tus clientes."],
				]}
			/>
			<PrimaryButton
				title={stage === 0 ? `Crear mi primer ${noun}` : stage === 1 ? "Crear mi primera sección" : "Ponerlos en una sección"}
				onPress={stage === 0 ? newProduct : stage === 1 ? newSection : placeHidden}
			/>
			<SecondaryButton title="Ver guía completa" onPress={openGuide} />
		</View>
	);

	const notice =
		stage !== "done" ? null : hidden.length > 0 ? (
			<View style={[styles.notice, { backgroundColor: colors.inputBg }]}>
				<Text style={[styles.noticeTitle, { color: colors.textPrimaryLight }]}>
					{hidden.length === 1 ? `1 ${noun} no está en ninguna sección` : `${hidden.length} ${noun}s no están en ninguna sección`}
				</Text>
				<Text style={{ color: colors.textPrimaryLight }}>Tus clientes todavía no {hidden.length === 1 ? "lo" : "los"} ven.</Text>
				<PrimaryButton title={hidden.length === 1 ? "Agregarlo a una sección" : "Agregarlos a una sección"} onPress={placeHidden} />
			</View>
		) : justDone ? (
			<View style={[styles.notice, { backgroundColor: colors.inputBg }]}>
				<Text style={[styles.noticeTitle, { color: colors.textPrimaryLight }]}>
					{business?.status === "active" ? "Listo, tus clientes ya pueden verlo." : "Listo. Lo verán cuando tu negocio esté activo."}
				</Text>
				<SecondaryButton title="Ver cómo se ve" onPress={onPreview} />
			</View>
		) : null;

	const renderSection = (item: any) => (
		<SectionItem
			kind={kind}
			section={item}
			colors={colors}
			onPress={canEditCatalog ? () => goToSection({ title: "Editar Sección", sectionId: item.id }) : undefined}
			onOpenMenu={canEditCatalog ? openMenu : undefined}
			handle={
				canDrag ? (
					<DragHandle
						color={colors.textSecondaryLight}
						label={`Mover ${item.name}`}
						onMove={drag.move(visible.indexOf(item))}
						onEnd={drag.drop}
					/>
				) : undefined
			}
		/>
	);
	const refreshControl = (
		<RefreshControl
			enabled={drag.dragging === null}
			refreshing={loadings.refresh}
			onRefresh={() => {
				handleRefresh();
				reload();
			}}
			colors={[colors.businessBg]}
		/>
	);
	const header = (
		<>
			{steps}
			{notice}
		</>
	);
	// Sin secciones, los pasos reemplazan a la lista, el buscador y el botón flotante: queda un solo camino.
	const onlySteps = pending && sections.length === 0;
	const empty =
		loadings.fetch && !loadings.refresh ? (
			<View style={styles.loaderContainer}>
				<ActivityIndicator size="large" color={colors.businessBg} />
			</View>
		) : (
			<EmptyState isFiltering={filtering} colors={colors} />
		);

	if (onlySteps) {
		return (
			<ScrollView contentContainerStyle={{ paddingBottom: tabClearance }} refreshControl={refreshControl}>
				{steps}
			</ScrollView>
		);
	}

	return (
		<>
			<View
				style={[
					styles.subHeaderContainer,
					{
						borderBottomColor: colors.borderLight,
					},
				]}
			>
				<View style={styles.searchRow}>
					<FilterButton groups={filterGroups} values={filters} onChange={setFilters} />
					<View style={styles.searchField}>
						<SearchInput
							value={searchTerm}
							onChangeText={setSearchTerm}
							onSearch={handleSearch}
							onClear={handleClearSearch}
							colors={colors}
							placeholder="Buscar sección"
						/>
					</View>
				</View>
			</View>

			{byAbc ? (
				<AlphabeticalList
					items={visible}
					getName={(s) => s.name}
					getKey={(s) => s.id}
					// Pocas secciones por negocio: con A–Z la tira de letras aparece desde 2.
					minIndexItems={2}
					contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
					renderItem={renderSection}
					refreshControl={refreshControl}
					ListEmptyComponent={empty}
					ListHeaderComponent={header}
				/>
			) : (
				// Son decenas: sin lista virtualizada la fila arrastrada puede pasar sobre las demás.
				<ScrollView
					scrollEnabled={drag.dragging === null}
					contentContainerStyle={[styles.listContent, { paddingBottom: tabClearance }]}
					refreshControl={refreshControl}
					keyboardShouldPersistTaps="handled"
				>
					{header}
					{visible.length === 0 ? (
						empty
					) : (
						<View style={styles.grid}>
							{visible.map((item, i) => (
								<View key={item.id} onLayout={drag.onLayout(i)} style={[isTablet ? styles.half : styles.full, drag.offset(i)]}>
									{renderSection(item)}
								</View>
							))}
						</View>
					)}
				</ScrollView>
			)}

			{canEditCatalog && (
			<FloatingButton
				label="Nueva Sección"
				iconName="add"
				onPress={() =>
					navigation.navigate("SectionForm", {
						title: "Nueva Sección",
						kind,
					})
				}
			/>
			)}
		</>
	);
};

const styles = StyleSheet.create({
	subHeaderContainer: {
		paddingTop: Spacing.md,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.xs,
		paddingBottom: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	searchRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
	},
	searchField: { flex: 1 },
	grid: { flexDirection: "row", flexWrap: "wrap" },
	full: { width: "100%" },
	half: { width: "50%" },
	guide: { padding: Spacing.md, gap: Spacing.sm, width: "100%", maxWidth: 640, alignSelf: "center" },
	guideTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	notice: { marginHorizontal: Spacing.md, marginTop: Spacing.sm, padding: Spacing.md, gap: Spacing.sm, borderRadius: BorderRadius.lg },
	noticeTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	listContent: {
		paddingTop: Spacing.xs,
		flexGrow: 1,
	},
	loaderContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
		minHeight: 200,
	},
});
