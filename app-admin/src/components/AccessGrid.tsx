// Cuadrícula de accesos (Pendientes, Usuarios, Negocios): se elige una sección y se regresa con la flecha del título.
import React, { useCallback } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Spacing } from "@coco/shared/config/theme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { Body, StatTile } from "@/components/ui";

export interface Access<T extends string> {
	value: T;
	label: string;
	icon: React.ComponentProps<typeof StatTile>["icon"];
	/** Número grande; sin él la tarjeta lleva solo ícono y nombre. */
	count?: string;
	tone?: React.ComponentProps<typeof StatTile>["tone"];
}

export function AccessGrid<T extends string>({ accesses, onPick }: { accesses: Access<T>[]; onPick: (value: T) => void }) {
	const wide = useIsWide();
	const isTablet = useIsTablet();
	const tabBarSpace = useTabBarClearance();
	// Cinco por renglón en computadora, tres en tablet, una en teléfono.
	const basis = wide ? "18%" : isTablet ? "30%" : "100%";
	return (
		<Body bottomSpace={tabBarSpace}>
			<View style={styles.grid}>
				{accesses.map((a) => (
					<StatTile key={a.value} label={a.label} value={a.count ?? ""} icon={a.icon} tone={a.tone} onPress={() => onPick(a.value)} style={{ flexBasis: basis }} />
				))}
			</View>
		</Body>
	);
}

/** Dentro de una sección, el «atrás» de Android vuelve primero a la cuadrícula. */
export const useBackToGrid = (inSection: boolean, close: () => void) =>
	useFocusEffect(
		useCallback(() => {
			if (!inSection) return;
			const back = BackHandler.addEventListener("hardwareBackPress", () => {
				close();
				return true;
			});
			return () => back.remove();
		}, [inSection, close]),
	);

const styles = StyleSheet.create({
	grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
});
