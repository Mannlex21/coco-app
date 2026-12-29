import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { NotificationBell } from "@coco/shared/components/NotificationBell";
import { TopBar, TopBarLayout, topBarSection, type TopBarTab } from "@coco/shared/components/TopBar";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusinessTabs } from "@/hooks/useBusinessTabs";

/** A qué pestaña pertenece cada pantalla que se abre encima de ellas; lo que no está aquí es de Perfil. */
const SECTION: Record<string, string> = {
	OrderDetail: "Pedidos",
	TableAccount: "Mesas",
	TableMenu: "Mesas",
	Kitchen: "Mesas",
	ProductForm: "Catálogo",
	ProductPicker: "Catálogo",
	VariantForm: "Catálogo",
	SectionForm: "Catálogo",
	SectionsOrder: "Catálogo",
	SectionProductsOrder: "Catálogo",
	ModifierGroupForm: "Catálogo",
	ModifierGroupPicker: "Catálogo",
	ModifierForm: "Catálogo",
	ModifierPicker: "Catálogo",
	CrossSellAssociation: "Catálogo",
	CrossSellItemsConfig: "Catálogo",
	AddItem: "Catálogo",
	LinkedOrder: "Catálogo",
	Inbox: "Perfil",
};

/** Envuelve el navegador principal: en pantalla ancha pone la barra de navegación encima de todas las pantallas. */
export const TopNavLayout = ({ state, navigation, children }: { state: any; navigation: any; children: React.ReactNode }) => (
	<TopBarLayout bar={<TopNav state={state} navigation={navigation} />}>{children}</TopBarLayout>
);

const TopNav = ({ state, navigation }: { state: any; navigation: any }) => {
	const { colors } = useTheme();
	const firstName = useAppStore((s) => s.user?.name?.split(" ")[0]);
	const business = useAppStore((s) => s.activeBusiness?.name);
	const { agendaTab, onlyAgenda, canOrders, canCatalog, hasTables, onlyTables, pendingCount, pendingAppointments } = useBusinessTabs();
	const { section, go } = topBarSection(state, navigation, SECTION);

	const tabs = [
		!onlyTables && { name: "Inicio", icon: "home-outline" },
		hasTables && { name: "Mesas", icon: "restaurant-outline" },
		canOrders && { name: "Pedidos", label: onlyAgenda ? "Agenda" : undefined, icon: onlyAgenda ? "calendar-outline" : "receipt-outline", badge: pendingCount },
		canOrders && agendaTab && { name: "Agenda", icon: "calendar-outline", badge: pendingAppointments },
		canCatalog && { name: "Catálogo", icon: "grid-outline" },
		{ name: "Perfil", icon: "person-outline" },
	].filter(Boolean) as TopBarTab[];

	return (
		<TopBar
			logoColor={colors.businessBg}
			tabs={tabs}
			section={section ?? "Perfil"}
			onTab={go}
			activeBg={colors.businessLight}
			accent={colors.businessBg}
			right={<NotificationBell />}
		>
			{/* El negocio se cambia en Perfil. */}
			<TouchableOpacity style={styles.business} onPress={() => go("Perfil")} accessibilityRole="button">
				<Text numberOfLines={1} style={[styles.small, { color: colors.textSecondaryLight }]}>
					¡Hola, {firstName ?? "Socio"}!
				</Text>
				<View style={styles.inline}>
					<Text numberOfLines={1} style={[styles.name, { color: colors.textPrimaryLight }]}>
						{business ?? "Configurar mi negocio"}
					</Text>
					<Ionicons name="chevron-down" size={16} color={colors.textPrimaryLight} />
				</View>
			</TouchableOpacity>
		</TopBar>
	);
};

const styles = StyleSheet.create({
	business: { maxWidth: 260 },
	small: { fontSize: FontSize.xs },
	inline: { flexDirection: "row", alignItems: "center", gap: 4 },
	name: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
