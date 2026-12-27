import React from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { NotificationBell } from "@coco/shared/components/NotificationBell";
import { TopBar, TopBarLayout, topBarSection } from "@coco/shared/components/TopBar";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { isActive, isOffer, useDriverStore } from "@/hooks/useDriverStore";

/** A qué pestaña pertenece cada pantalla que se abre encima de ellas; lo que no está aquí es de «Perfil». */
const SECTION: Record<string, string> = {
	OrderDetail: "Pedidos",
	MyRoute: "Pedidos",
	Reviews: "Inicio",
	Inbox: "Perfil",
};

/** Envuelve el navegador principal: en pantalla ancha pone la barra de navegación encima de todas las pantallas. */
export const TopNavLayout = ({ state, navigation, children }: { state: any; navigation: any; children: React.ReactNode }) => (
	<TopBarLayout bar={<TopNav state={state} navigation={navigation} />}>{children}</TopBarLayout>
);

const TopNav = ({ state, navigation }: { state: any; navigation: any }) => {
	const { colors } = useTheme();
	const firstName = useAppStore((s) => s.user?.name?.split(" ")[0]);
	const pending = useDriverStore((s) => s.orders.filter((o) => isOffer(o) || isActive(o)).length);
	const invitations = useDriverStore((s) => s.links.filter((l) => l.status === "pending").length);
	const { section, go } = topBarSection(state, navigation, SECTION);

	return (
		<TopBar
			logoColor={colors.driverBg}
			tabs={[
				{ name: "Inicio", icon: "home-outline" },
				{ name: "Pedidos", icon: "receipt-outline", badge: pending },
				{ name: "Perfil", icon: "person-outline", badge: invitations },
			]}
			section={section ?? "Perfil"}
			onTab={go}
			activeBg={colors.inputBg}
			accent={colors.driverBg}
			right={<NotificationBell />}
		>
			<TouchableOpacity onPress={() => go("Perfil")} accessibilityRole="button">
				<Text style={[styles.small, { color: colors.textSecondaryLight }]}>¡Hola, {firstName ?? "repartidor"}!</Text>
				<Text style={[styles.name, { color: colors.textPrimaryLight }]}>Coco Repartidor</Text>
			</TouchableOpacity>
		</TopBar>
	);
};

const styles = StyleSheet.create({
	small: { fontSize: FontSize.xs },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
