import React from "react";
import { StyleSheet, View } from "react-native";
import { create } from "zustand";
import { NotificationBell } from "@coco/shared/components/NotificationBell";
import { TopBar, TopBarLayout, topBarSection } from "@coco/shared/components/TopBar";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Cuántos pendientes hay: lo carga el navegador de pestañas y lo leen las dos barras. */
export const usePendingStore = create(() => ({ count: 0 }));

/** A qué pestaña pertenece cada pantalla que se abre encima de ellas; lo que no está aquí es de «Más». */
const SECTION: Record<string, string> = {
	BusinessDetail: "Negocios",
	BusinessCatalog: "Negocios",
	UserDetail: "Usuarios",
	Inbox: "",
};

/** Envuelve el navegador principal: en pantalla ancha pone la barra de navegación encima de todas las pantallas. */
export const TopNavLayout = ({ state, navigation, children }: { state: any; navigation: any; children: React.ReactNode }) => (
	<TopBarLayout bar={<TopNav state={state} navigation={navigation} />}>{children}</TopBarLayout>
);

const TopNav = ({ state, navigation }: { state: any; navigation: any }) => {
	const { colors } = useTheme();
	const firstName = useAppStore((s) => s.user?.name?.split(" ")[0]);
	const pending = usePendingStore((s) => s.count);
	const { section, go } = topBarSection(state, navigation, SECTION);

	return (
		<TopBar
			logoColor={colors.adminBg}
			tabs={[
				{ name: "Resumen", icon: "pulse-outline" },
				{ name: "Negocios", icon: "storefront-outline" },
				{ name: "Pendientes", icon: "checkmark-done-outline", badge: pending },
				{ name: "Usuarios", icon: "people-outline" },
				{ name: "Más", icon: "menu-outline" },
			]}
			section={section ?? "Más"}
			onTab={go}
			activeBg={colors.inputBg}
			accent={colors.adminBg}
			right={<NotificationBell />}
		>
			<View>
				<Text style={[styles.small, { color: colors.textSecondaryLight }]}>¡Hola, {firstName ?? "Admin"}!</Text>
				<Text style={[styles.name, { color: colors.textPrimaryLight }]}>Coco Admin</Text>
			</View>
		</TopBar>
	);
};

const styles = StyleSheet.create({
	small: { fontSize: FontSize.xs },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
