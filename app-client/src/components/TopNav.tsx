import React, { useState } from "react";
import { StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { NotificationBell } from "@coco/shared/components/NotificationBell";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { TopBar, TopBarLayout, topBarSection } from "@coco/shared/components/TopBar";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { ROOMY_WIDTH } from "@coco/shared/hooks/useIsTablet";
import { useOrderStore } from "@coco/shared/hooks/useOrderStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AddressSheet } from "@/components/AddressSheet";
import { CartBar } from "@/components/CartBar";
import { useHomeSearch } from "@/hooks/useHomeSearch";
import { isActiveOrder } from "@/utils/orderUi";

const TABS = [
	{ name: "Inicio", icon: "home-outline" },
	{ name: "Mandados", icon: "bicycle-outline" },
	{ name: "Pedidos", icon: "receipt-outline" },
	{ name: "Perfil", icon: "person-outline" },
] as const;

/** A qué pestaña pertenece cada pantalla que se abre encima de ellas. */
const SECTION: Record<string, string> = {
	BusinessDetail: "Inicio",
	ProductDetail: "Inicio",
	BusinessInfo: "Inicio",
	Errand: "Mandados",
	OrderDetail: "Pedidos",
	Tracking: "Pedidos",
	UserSetup: "Perfil",
	Inbox: "Perfil",
	Cards: "Perfil",
	Addresses: "Perfil",
	AddressForm: "Perfil",
	Legal: "Perfil",
	DeleteAccount: "Perfil",
	ChangePassword: "Perfil",
};

/** Envuelve el navegador principal: en pantalla ancha pone la barra de navegación encima de todas las pantallas. */
export const TopNavLayout = ({ state, navigation, children }: { state: any; navigation: any; children: React.ReactNode }) => (
	<TopBarLayout bar={<TopNav state={state} navigation={navigation} />}>{children}</TopBarLayout>
);

const TopNav = ({ state, navigation }: { state: any; navigation: any }) => {
	const { colors } = useTheme();
	const roomy = useWindowDimensions().width >= ROOMY_WIDTH;
	const firstName = useAppStore((s) => s.user?.name?.split(" ")[0]);
	const address = useAddressStore(selectCurrentAddress);
	const activeOrders = useOrderStore((s) => s.orders.filter(isActiveOrder).length);
	const { search, setSearch } = useHomeSearch();
	const [addressOpen, setAddressOpen] = useState(false);
	const { section, onTabs, go } = topBarSection(state, navigation, SECTION);

	const onSearch = (text: string) => {
		setSearch(text);
		// Los resultados salen en Inicio.
		if (text && (!onTabs || section !== "Inicio")) go("Inicio");
	};

	return (
		<TopBar
			logoColor={colors.clientBg}
			tabs={TABS.map((tab) => (tab.name === "Pedidos" ? { ...tab, badge: activeOrders } : tab))}
			section={section}
			onTab={go}
			activeBg={colors.clientLight}
			accent={colors.clientBg}
			right={
				<>
					<NotificationBell />
					<CartBar variant="header" />
				</>
			}
		>
			<TouchableOpacity
				style={styles.address}
				// Sin dirección guardada no hay nada que elegir: va directo al formulario.
				onPress={() => (address ? setAddressOpen(true) : navigation.navigate("AddressForm", {}))}
				accessibilityRole="button"
			>
				<Text numberOfLines={1} style={[styles.small, { color: colors.textSecondaryLight }]}>
					{roomy && firstName ? `¡Hola, ${firstName}! · ` : ""}Entregar en
				</Text>
				<View style={styles.inline}>
					<Text numberOfLines={1} style={[styles.addressName, { color: colors.textPrimaryLight }]}>
						{address ? address.name : "Agregar dirección"}
					</Text>
					<Ionicons name="chevron-down" size={16} color={colors.textPrimaryLight} />
				</View>
			</TouchableOpacity>
			<View style={styles.search}>
				<SearchInput value={search} onChangeText={onSearch} onClear={() => setSearch("")} colors={colors} placeholder="Buscar negocios, productos o servicios" />
			</View>
			<AddressSheet visible={addressOpen} onClose={() => setAddressOpen(false)} />
		</TopBar>
	);
};

const styles = StyleSheet.create({
	address: { maxWidth: 200 },
	small: { fontSize: FontSize.xs },
	inline: { flexDirection: "row", alignItems: "center", gap: 4 },
	addressName: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	search: { flex: 1, maxWidth: 560 },
});
