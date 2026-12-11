import { DashboardHeader } from "@/screens/Dashboard/components";
import { useState, useRef } from "react";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import {
	View,
	StyleSheet,
	TouchableOpacity,
	ScrollView,
	type ScrollViewInstance,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Spacing, FontSize, FontWeight, BorderRadius } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { EmptyState } from "@coco/shared/components";
import { useNavigation } from "@react-navigation/native";
import { SectionsTab } from "@/screens/Catalog/Tabs/Sections/SectionsTab";
import { ProductsTab } from "@/screens/Catalog/Tabs/Products/ProductsTab";
import { ModifiersGroupTab } from "@/screens/Catalog/Tabs/ModifiersGroup/ModifiersGroupTab";
import { ModifiersTab } from "@/screens/Catalog/Tabs/Modifiers/ModifiersTab";
import { CrossSellsTab } from "@/screens/Catalog/Tabs/CrossSells/CrossSellsTab";
import { BusinessPreviewModal } from "@/screens/Catalog/Preview/BusinessPreviewModal";

type TabType =
	"secciones" | "productos" | "grupoModificadores" | "modificadores" | "ventasCruzadas";

interface TabItem {
	id: TabType;
	title: string;
	IconComponent: typeof Ionicons | typeof MaterialIcons;
	iconName: React.ComponentProps<
		typeof Ionicons | typeof MaterialIcons
	>["name"];
}

// Aviso según el estado del negocio: el catálogo se puede armar antes de la aprobación, pero no se vende.
const STATUS_NOTE: Record<string, string> = {
	pending_approval:
		"Tu negocio está en revisión. Ve armando tu catálogo: los clientes lo verán cuando la plataforma lo apruebe.",
	inactive:
		"Tu negocio está desactivado: los clientes no ven tu catálogo. Reactívalo desde Perfil → Información del negocio.",
	suspended:
		"Tu negocio está suspendido: los clientes no ven tu catálogo. Contacta a la plataforma.",
};

export const CatalogScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const [activeTab, setActiveTab] = useState<TabType>("secciones");
	const [previewing, setPreviewing] = useState(false);
	const isTablet = useIsTablet();
	const scrollViewRef = useRef<ScrollViewInstance>(null);
	const [scrollViewWidth, setScrollViewWidth] = useState(0);
	const tabsLayouts = useRef<Record<string, { x: number; width: number }>>(
		{},
	);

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

	return (
		<View style={styles.container}>
			<DashboardHeader
				label="Catálogo"
				extraAction={
					<TouchableOpacity
						onPress={() => setPreviewing(true)}
						style={[styles.previewBtn, isTablet && styles.previewBtnWide, { backgroundColor: colors.inputBg }]}
						activeOpacity={0.7}
						accessibilityRole="button"
						accessibilityLabel="Vista previa de tu negocio"
					>
						<Ionicons name="eye-outline" size={22} color={colors.textPrimaryLight} />
						{isTablet && (
							<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.semibold }}>Vista previa</Text>
						)}
					</TouchableOpacity>
				}
			/>
			<BusinessPreviewModal visible={previewing} business={activeBusiness} onClose={() => setPreviewing(false)} />
			{statusNote && (
				<View style={[styles.statusNote, { backgroundColor: colors.surfaceLight, borderBottomColor: colors.borderLight }]}>
					<Ionicons name="information-circle-outline" size={18} color={colors.textSecondaryLight} />
					<Text style={[styles.statusNoteText, { color: colors.textSecondaryLight }]}>{statusNote}</Text>
				</View>
			)}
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
					onLayout={(e) =>
						setScrollViewWidth(e.nativeEvent.layout.width)
					}
				>
					{TABS.map((tab) => {
						const active = activeTab === tab.id;
						const tintColor = active
							? colors.textPrimaryLight
							: colors.textSecondaryLight;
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
									<IconComponent
										name={tab.iconName as any}
										size={16}
										color={tintColor}
									/>
									<Text
										style={[
											styles.tabText,
											{
												color: tintColor,
												fontWeight: active
													? FontWeight.bold
													: FontWeight.medium,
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

			{activeTab === "secciones" && <SectionsTab />}
			{activeTab === "productos" && <ProductsTab />}
			{activeTab === "grupoModificadores" && <ModifiersGroupTab />}
			{activeTab === "modificadores" && <ModifiersTab />}
			{activeTab === "ventasCruzadas" && <CrossSellsTab />}
		</View>
	);
};

const styles = StyleSheet.create({
	// Misma forma que la campana de notificaciones (NotificationBell).
	// En tablet el botón se ensancha para llevar el texto junto al ícono.
	previewBtnWide: { flexDirection: "row", gap: 8, paddingHorizontal: Spacing.md, width: undefined },
	previewBtn: { width: 44, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	container: { flex: 1 },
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
