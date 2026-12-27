import React, { useState } from "react";
import { StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getFocusedRouteNameFromRoute, StackActions } from "@react-navigation/native";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { NotificationBell } from "@coco/shared/components/NotificationBell";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { selectCurrentAddress, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { CONTENT_MAX_WIDTH, ROOMY_WIDTH, useIsWide } from "@coco/shared/hooks/useIsTablet";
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
	Cards: "Perfil",
	Addresses: "Perfil",
	AddressForm: "Perfil",
	Legal: "Perfil",
	DeleteAccount: "Perfil",
	ChangePassword: "Perfil",
};

/** Envuelve el navegador principal: en pantalla ancha pone la barra de navegación encima de todas las pantallas. */
export const TopNavLayout = ({ state, navigation, children }: { state: any; navigation: any; children: React.ReactNode }) => {
	const wide = useIsWide();
	return (
		<View style={styles.flex}>
			{wide && <TopNav state={state} navigation={navigation} />}
			<View style={styles.flex}>{children}</View>
		</View>
	);
};

const TopNav = ({ state, navigation }: { state: any; navigation: any }) => {
	const { colors } = useTheme();
	const roomy = useWindowDimensions().width >= ROOMY_WIDTH;
	const firstName = useAppStore((s) => s.user?.name?.split(" ")[0]);
	const address = useAddressStore(selectCurrentAddress);
	const activeOrders = useOrderStore((s) => s.orders.filter(isActiveOrder).length);
	const { search, setSearch } = useHomeSearch();
	const [addressOpen, setAddressOpen] = useState(false);

	const route = state.routes[state.index];
	const section = route.name === "Tabs" ? (getFocusedRouteNameFromRoute(route) ?? "Inicio") : SECTION[route.name];
	const go = (screen: string) => navigation.dispatch(StackActions.popTo("Tabs", { screen }));

	const onSearch = (text: string) => {
		setSearch(text);
		// Los resultados salen en Inicio.
		if (text && (route.name !== "Tabs" || section !== "Inicio")) go("Inicio");
	};

	return (
		<View style={[styles.bar, { backgroundColor: colors.surfaceLight, borderBottomColor: colors.borderLight }]}>
			<View style={[styles.row, roomy && styles.rowRoomy]}>
				<TouchableOpacity onPress={() => go("Inicio")} style={styles.logo} accessibilityRole="link" accessibilityLabel="Coco, ir a Inicio">
					<CocoWordmark width={roomy ? 130 : 108} color={colors.clientBg} />
				</TouchableOpacity>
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
				<View style={styles.tabs}>
					{TABS.map(({ name, icon }) => {
						const active = name === section;
						const fg = active ? colors.textPrimaryLight : colors.textSecondaryLight;
						return (
							<TouchableOpacity
								key={name}
								onPress={() => go(name)}
								style={[styles.tab, !roomy && styles.tabStacked, active && { backgroundColor: colors.clientLight }]}
								accessibilityRole="button"
								accessibilityState={{ selected: active }}
								accessibilityLabel={name}
							>
								<Ionicons name={icon} size={20} color={fg} />
								<Text style={[roomy ? styles.tabText : styles.tabTextSmall, { color: fg }]}>{name}</Text>
								{name === "Pedidos" && activeOrders > 0 && (
									<View style={[styles.badge, { backgroundColor: colors.clientBg }]}>
										<Text style={[styles.badgeText, { color: colors.textOnPrimary }]}>{activeOrders > 9 ? "+9" : activeOrders}</Text>
									</View>
								)}
							</TouchableOpacity>
						);
					})}
				</View>
				<NotificationBell />
				<CartBar variant="header" />
			</View>
			<AddressSheet visible={addressOpen} onClose={() => setAddressOpen(false)} />
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	bar: { borderBottomWidth: 1 },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		width: "100%",
		maxWidth: CONTENT_MAX_WIDTH,
		alignSelf: "center",
		paddingHorizontal: Spacing.lg,
		paddingVertical: Spacing.sm,
		minHeight: 76,
	},
	rowRoomy: { gap: Spacing.md },
	logo: { marginHorizontal: -Spacing.sm },
	address: { maxWidth: 200 },
	small: { fontSize: FontSize.xs },
	inline: { flexDirection: "row", alignItems: "center", gap: 4 },
	addressName: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	search: { flex: 1, maxWidth: 560 },
	tabs: { flexDirection: "row", gap: Spacing.xs, marginLeft: "auto" },
	tab: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.sm, minHeight: 44, paddingHorizontal: 12, borderRadius: BorderRadius.md },
	tabStacked: { flexDirection: "column", gap: 2, minHeight: 52, minWidth: 68, paddingHorizontal: Spacing.xs },
	tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	tabTextSmall: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	badge: { position: "absolute", top: 0, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center" },
	badgeText: { fontSize: 10, fontWeight: FontWeight.bold },
});
