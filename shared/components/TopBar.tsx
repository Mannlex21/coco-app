// Barra de navegación de pantalla ancha (computadora y tablet horizontal) de las apps. En lo demás no existe.
import React, { ComponentProps } from "react";
import { StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getFocusedRouteNameFromRoute, StackActions } from "@react-navigation/native";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { CONTENT_MAX_WIDTH, ROOMY_WIDTH, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface TopBarTab {
	name: string;
	/** Texto visible si no es el nombre de la pestaña. */
	label?: string;
	icon: ComponentProps<typeof Ionicons>["name"];
	badge?: number;
}

/** La sección de la pantalla actual y cómo volver a una pestaña, a partir del navegador principal. */
export const topBarSection = (state: any, navigation: any, sections: Record<string, string>) => {
	const route = state.routes[state.index];
	return {
		section: route.name === "Tabs" ? (getFocusedRouteNameFromRoute(route) ?? state.routes[0]?.state?.routeNames?.[0] ?? "Inicio") : sections[route.name],
		onTabs: route.name === "Tabs",
		go: (screen: string) => navigation.dispatch(StackActions.popTo("Tabs", { screen })),
	};
};

/** Envuelve el navegador principal (prop `layout`): en pantalla ancha pone `bar` encima de todas las pantallas. */
export const TopBarLayout = ({ bar, children }: { bar: React.ReactNode; children: React.ReactNode }) => {
	const wide = useIsWide();
	return (
		<View style={styles.flex}>
			{wide && bar}
			<View style={styles.flex}>{children}</View>
		</View>
	);
};

interface Props {
	logoColor: string;
	tabs: TopBarTab[];
	section?: string;
	onTab: (name: string) => void;
	/** Fondo de la pestaña activa y color de sus contadores. */
	activeBg: string;
	accent: string;
	/** Entre el logo y las pestañas: dirección, negocio, buscador. */
	children?: React.ReactNode;
	/** Después de las pestañas: campana, carrito. */
	right?: React.ReactNode;
}

export const TopBar = ({ logoColor, tabs, section, onTab, activeBg, accent, children, right }: Props) => {
	const { colors } = useTheme();
	const roomy = useWindowDimensions().width >= ROOMY_WIDTH;
	return (
		<View style={[styles.bar, { backgroundColor: colors.surfaceLight, borderBottomColor: colors.borderLight }]}>
			<View style={[styles.row, roomy && styles.rowRoomy]}>
				<TouchableOpacity onPress={() => onTab(tabs[0].name)} style={styles.logo} accessibilityRole="link" accessibilityLabel={`Coco, ir a ${tabs[0].name}`}>
					<CocoWordmark width={roomy ? 130 : 108} color={logoColor} />
				</TouchableOpacity>
				{children}
				<View style={styles.tabs}>
					{tabs.map(({ name, label = name, icon, badge }) => {
						const active = name === section;
						const fg = active ? colors.textPrimaryLight : colors.textSecondaryLight;
						return (
							<TouchableOpacity
								key={name}
								onPress={() => onTab(name)}
								style={[styles.tab, !roomy && styles.tabStacked, active && { backgroundColor: activeBg }]}
								accessibilityRole="button"
								accessibilityState={{ selected: active }}
								accessibilityLabel={label}
							>
								<Ionicons name={icon} size={20} color={fg} />
								<Text style={[roomy ? styles.tabText : styles.tabTextSmall, { color: fg }]}>{label}</Text>
								{!!badge && (
									<View style={[styles.badge, { backgroundColor: accent }]}>
										<Text style={[styles.badgeText, { color: colors.textOnPrimary }]}>{badge > 9 ? "+9" : badge}</Text>
									</View>
								)}
							</TouchableOpacity>
						);
					})}
				</View>
				{right}
			</View>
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
	tabs: { flexDirection: "row", gap: Spacing.xs, marginLeft: "auto" },
	tab: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.sm, minHeight: 44, paddingHorizontal: 12, borderRadius: BorderRadius.md },
	tabStacked: { flexDirection: "column", gap: 2, minHeight: 52, minWidth: 68, paddingHorizontal: Spacing.xs },
	tabText: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	tabTextSmall: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	badge: { position: "absolute", top: 0, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: "center", justifyContent: "center" },
	badgeText: { fontSize: 10, fontWeight: FontWeight.bold },
});
