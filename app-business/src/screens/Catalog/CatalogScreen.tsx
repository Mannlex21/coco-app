import { DashboardHeader } from "@/screens/Dashboard/components";
import { useState, useRef, useCallback, type ReactNode } from "react";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { View, StyleSheet, TouchableOpacity, ScrollView, BackHandler, type ScrollViewInstance } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Spacing, FontSize, FontWeight, BorderRadius } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { PAGE, PageColumn, PageTitle } from "@coco/shared/components/WideLayout";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { EmptyState } from "@coco/shared/components";
import { HeaderActionContext } from "@coco/shared/components/FloatingButton";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { SectionsTab } from "@/screens/Catalog/Tabs/Sections/SectionsTab";
import { ProductsTab } from "@/screens/Catalog/Tabs/Products/ProductsTab";
import { ModifiersGroupTab } from "@/screens/Catalog/Tabs/ModifiersGroup/ModifiersGroupTab";
import { ModifiersTab } from "@/screens/Catalog/Tabs/Modifiers/ModifiersTab";
import { CrossSellsTab } from "@/screens/Catalog/Tabs/CrossSells/CrossSellsTab";
import { BusinessPreviewModal } from "@/screens/Catalog/Preview/BusinessPreviewModal";
import { CatalogHelpSheet, type HelpTab } from "@/screens/Catalog/components/CatalogHelp";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";

type TabType = "secciones" | "productos" | "grupoModificadores" | "modificadores" | "ventasCruzadas";

interface TabItem {
	id: TabType;
	title: string;
	IconComponent: typeof Ionicons | typeof MaterialIcons;
	iconName: React.ComponentProps<typeof Ionicons | typeof MaterialIcons>["name"];
}

type Area = "products" | "services";

const AREAS = [
	{ id: "services", title: "Servicios", icon: "calendar-outline" },
	{ id: "products", title: "Productos", icon: "cube-outline" },
] as const;

// Aviso según el estado del negocio: el catálogo se puede armar antes de la aprobación, pero no se vende.
const STATUS_NOTE: Record<string, string> = {
	pending_approval:
		"Tu negocio está en revisión. Ve armando tu catálogo: los clientes lo verán cuando la plataforma lo apruebe.",
	inactive:
		"Tu negocio está desactivado: los clientes no ven tu catálogo. Reactívalo desde Perfil → Información del negocio.",
	suspended: "Tu negocio está suspendido: los clientes no ven tu catálogo. Contacta a la plataforma.",
};

export const CatalogScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const [activeTab, setActiveTab] = useState<TabType>("secciones");
	// Con productos y servicios se elige primero cuál catálogo abrir; con uno solo se entra directo.
	const modes = activeBusiness?.fulfillmentModes ?? [];
	const hasService = modes.includes("service");
	const both = hasService && modes.some((m) => m !== "service");
	const [picked, setPicked] = useState<{ business: string; area: Area } | null>(null);
	const area: Area | null = both
		? picked?.business === activeBusiness?.id
			? (picked?.area ?? null)
			: null
		: hasService
			? "services"
			: "products";

	// El «atrás» de Android vuelve a las dos tarjetas.
	useFocusEffect(
		useCallback(() => {
			if (!both || !area) return;
			const sub = BackHandler.addEventListener("hardwareBackPress", () => {
				setPicked(null);
				return true;
			});
			return () => sub.remove();
		}, [both, area]),
	);
	const [previewing, setPreviewing] = useState(false);
	const [helping, setHelping] = useState(false);
	const canEditCatalog = usePermission("catalog_edit");
	// Tablet y web: el «Nuevo …» de la pestaña abierta va a la derecha de «Vista previa».
	const [addButton, setAddButton] = useState<ReactNode>(null);
	const isTablet = useIsTablet();
	const wide = useIsWide();
	const scrollViewRef = useRef<ScrollViewInstance>(null);
	const [scrollViewWidth, setScrollViewWidth] = useState(0);
	const tabsLayouts = useRef<Record<string, { x: number; width: number }>>({});

	const TABS: TabItem[] = [
		{
			id: "secciones",
			title: "Secciones",
			IconComponent: Ionicons,
			iconName: "folder-open-outline",
		},
		{
			id: "productos",
			title: "Productos",
			IconComponent: Ionicons,
			iconName: "cube-outline",
		},
		{
			id: "grupoModificadores",
			title: "Grupo de modificadores",
			IconComponent: MaterialIcons,
			iconName: "add-chart",
		},
		{
			id: "modificadores",
			title: "Modificadores",
			IconComponent: Ionicons,
			iconName: "options-outline",
		},
		{
			id: "ventasCruzadas",
			title: "Ventas Cruzadas",
			IconComponent: MaterialIcons,
			iconName: "sell",
		},
	];

	const tabs: TabItem[] =
		area === "services" ? [TABS[0], { ...TABS[1], title: "Servicios", iconName: "calendar-outline" }] : TABS;
	const currentTab = tabs.some((t) => t.id === activeTab) ? activeTab : tabs[0].id;

	const openArea = (next: Area) => {
		setActiveTab("secciones");
		setPicked({ business: activeBusiness!.id, area: next });
	};

	const handleTabPress = (tabId: TabType) => {
		setActiveTab(tabId);

		const tabLayout = tabsLayouts.current[tabId];
		if (tabLayout && scrollViewRef.current) {
			const tabCenter = tabLayout.x + tabLayout.width / 2;
			const scrollToX = tabCenter - scrollViewWidth / 2;

			scrollViewRef.current.scrollTo({
				x: Math.max(0, scrollToX),
				animated: true,
			});
		}
	};

	// Sin negocio no hay catálogo que cargar: sin esto los listados se quedaban cargando para siempre.
	if (!activeBusiness) {
		return (
			<View style={[styles.container, styles.noBusiness]}>
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="Aún no tienes un negocio"
					description="Registra tu negocio desde Inicio para empezar a armar tu catálogo."
				/>
				<TouchableOpacity
					style={[styles.registerBtn, { backgroundColor: colors.businessBg }]}
					onPress={() => navigation.navigate("BusinessSetup", { title: "Registrar Negocio" })}
					activeOpacity={0.8}
				>
					<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold }}>
						Registrar negocio
					</Text>
				</TouchableOpacity>
			</View>
		);
	}
	const statusNote = STATUS_NOTE[activeBusiness.status];
	const title = both && area ? `Catálogo · ${area === "services" ? "Servicios" : "Productos"}` : "Catálogo";
	const onBack = both && area ? () => setPicked(null) : undefined;
	const previewButton = (
		<TouchableOpacity
			onPress={() => setPreviewing(true)}
			style={[
				styles.previewBtn,
				isTablet && styles.previewBtnWide,
				{ backgroundColor: colors.inputBg },
			]}
			activeOpacity={0.7}
			accessibilityRole="button"
			accessibilityLabel="Vista previa de tu negocio"
		>
			<Ionicons name="eye-outline" size={22} color={colors.textPrimaryLight} />
			{isTablet && (
				<Text
					style={{
						color: colors.textPrimaryLight,
						fontSize: FontSize.md,
						fontWeight: FontWeight.semibold,
					}}
				>
					Vista previa
				</Text>
			)}
		</TouchableOpacity>
	);

	const service = area === "services";
	const noun = service ? "Servicio" : "Producto";
	// Lo que abre el botón de crear del panel de ayuda; las sugerencias piden elegir antes un producto.
	const create: Partial<Record<HelpTab, () => void>> = {
		secciones: () => navigation.navigate("SectionForm", { title: "Nueva Sección", kind: service ? "service" : "product" }),
		productos: () => navigation.navigate("ProductForm", { title: `Nuevo ${noun}`, kind: service ? "service" : "product" }),
		grupoModificadores: () => navigation.navigate("ModifierGroupForm", { title: "Nuevo Grupo de Modificadores" }),
		modificadores: () => navigation.navigate("ModifierForm", {}),
	};

	const actions = (
		<View style={styles.actions}>
			{area && (
				<TouchableOpacity
					onPress={() => setHelping(true)}
					style={[styles.previewBtn, { backgroundColor: colors.inputBg }]}
					activeOpacity={0.7}
					accessibilityRole="button"
					accessibilityLabel="Ayuda para armar tu catálogo"
				>
					<Ionicons name="help" size={22} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			)}
			{previewButton}
			{addButton}
		</View>
	);

	return (
		<HeaderActionContext.Provider value={setAddButton}>
		<View style={styles.container}>
			<PageColumn max={PAGE.grid}>
			{/* En pantalla ancha el negocio y la campana están en la barra de arriba (TopNav). */}
			{wide ? (
				<PageTitle title={title} onBack={onBack} right={actions} />
			) : (
				<DashboardHeader label={title} onBack={onBack} extraAction={actions} />
			)}
			<BusinessPreviewModal visible={previewing} business={activeBusiness} onClose={() => setPreviewing(false)} />
			<CatalogHelpSheet
				visible={helping}
				onClose={() => setHelping(false)}
				tab={currentTab}
				service={service}
				examples={examplesFor(activeBusiness.category, service ? "service" : "product")}
				onAction={canEditCatalog ? create[currentTab] : undefined}
			/>
			{statusNote && (
				<View
					style={[
						styles.statusNote,
						{ backgroundColor: colors.surfaceLight, borderBottomColor: colors.borderLight },
					]}
				>
					<Ionicons name="information-circle-outline" size={18} color={colors.textSecondaryLight} />
					<Text style={[styles.statusNoteText, { color: colors.textSecondaryLight }]}>{statusNote}</Text>
				</View>
			)}
			{!area ? (
				<View style={styles.areas}>
					{AREAS.map((a) => (
						<TouchableOpacity
							key={a.id}
							style={[
								styles.areaCard,
								{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
							]}
							onPress={() => openArea(a.id)}
							accessibilityRole="button"
							activeOpacity={0.8}
						>
							<Ionicons name={a.icon} size={32} color={colors.textPrimaryLight} />
							<Text style={[styles.areaTitle, { color: colors.textPrimaryLight }]}>{a.title}</Text>
							<View style={styles.areaChevron}>
								<Ionicons name="chevron-forward" size={22} color={colors.textSecondaryLight} />
							</View>
						</TouchableOpacity>
					))}
				</View>
			) : (
				<>
					<View
						style={[
							styles.header,
							{
								backgroundColor: colors.surfaceLight,
								borderBottomColor: colors.borderLight,
							},
						]}
					>
						<ScrollView
							ref={scrollViewRef}
							horizontal={true}
							showsHorizontalScrollIndicator={false}
							contentContainerStyle={styles.tabsContainer}
							onLayout={(e) => setScrollViewWidth(e.nativeEvent.layout.width)}
						>
							{tabs.map((tab) => {
								const active = currentTab === tab.id;
								const tintColor = active ? colors.textPrimaryLight : colors.textSecondaryLight;
								const { IconComponent } = tab;

								return (
									<TouchableOpacity
										key={tab.id}
										style={[
											styles.tabButton,
											{
												borderBottomColor: active
													? colors.textPrimaryLight
													: colors.backgroundLight,
											},
										]}
										onPress={() => handleTabPress(tab.id)}
										activeOpacity={0.8}
										onLayout={(e) => {
											tabsLayouts.current[tab.id] = {
												x: e.nativeEvent.layout.x,
												width: e.nativeEvent.layout.width,
											};
										}}
									>
										<View style={styles.tabContent}>
											<IconComponent name={tab.iconName as any} size={16} color={tintColor} />
											<Text
												style={[
													styles.tabText,
													{
														color: tintColor,
														fontWeight: active ? FontWeight.bold : FontWeight.medium,
													},
												]}
											>
												{tab.title}
											</Text>
										</View>
									</TouchableOpacity>
								);
							})}
						</ScrollView>
					</View>

					{currentTab === "secciones" && <SectionsTab key={area} kind={area === "services" ? "service" : "product"} onPreview={() => setPreviewing(true)} />}
					{currentTab === "productos" && (
						<ProductsTab
							key={area}
							service={area === "services"}
							kind={both ? (area === "services" ? "service" : "product") : undefined}
						/>
					)}
					{currentTab === "grupoModificadores" && <ModifiersGroupTab />}
					{currentTab === "modificadores" && <ModifiersTab />}
					{currentTab === "ventasCruzadas" && <CrossSellsTab />}
				</>
			)}
			</PageColumn>
		</View>
		</HeaderActionContext.Provider>
	);
};

const styles = StyleSheet.create({
	// Misma forma que la campana de notificaciones (NotificationBell).
	// En tablet el botón se ensancha para llevar el texto junto al ícono.
	actions: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	previewBtnWide: { flexDirection: "row", gap: 8, paddingHorizontal: Spacing.md, width: "auto" },
	previewBtn: {
		width: 44,
		height: 44,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
	},
	container: { flex: 1 },
	areas: { gap: Spacing.md, padding: Spacing.md },
	areaCard: {
		alignItems: "center",
		gap: Spacing.sm,
		paddingVertical: Spacing.xl,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	areaChevron: { position: "absolute", right: Spacing.md, top: 0, bottom: 0, justifyContent: "center" },
	areaTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	noBusiness: { alignItems: "center", justifyContent: "center" },
	registerBtn: {
		marginTop: Spacing.md,
		paddingVertical: Spacing.sm + 2,
		paddingHorizontal: Spacing.xl,
		borderRadius: 8,
	},
	statusNote: {
		flexDirection: "row",
		alignItems: "flex-start",
		gap: Spacing.sm,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	statusNoteText: { flex: 1, fontSize: FontSize.sm },
	header: {
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	tabsContainer: {
		flexDirection: "row",
		paddingHorizontal: Spacing.md,
	},
	tabButton: {
		paddingVertical: Spacing.sm + 2,
		paddingHorizontal: Spacing.md,
		alignItems: "center",
		justifyContent: "center",
		borderBottomWidth: 2,
	},
	tabContent: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
	},
	tabText: {
		fontSize: FontSize.sm,
	},
});
