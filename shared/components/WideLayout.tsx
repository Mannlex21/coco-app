// Piezas de tablet y computadora (lineamiento en docs/DISENO_WEB_TABLET.md). En teléfono no cambian nada.
import React from "react";
import { ScrollView, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StickyFooter, type Notice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Anchos máximos del contenido: lista o formulario, dos columnas, rejilla de tarjetas y catálogo. */
export const PAGE = { narrow: 720, split: 1080, grid: 1200, full: 1440 } as const;

/** Columna centrada. En teléfono devuelve los hijos tal cual. */
export const PageColumn = ({ children, max = PAGE.narrow }: { children: React.ReactNode; max?: number }) => {
	const tablet = useIsTablet();
	return tablet ? <View style={[styles.column, { maxWidth: max }]}>{children}</View> : <>{children}</>;
};

/** Contenido y `Dock`: lado a lado en pantalla ancha, apilados en lo demás. */
export const Split = ({ children }: { children: React.ReactNode }) => {
	const tablet = useIsTablet();
	const wide = useIsWide();
	// La vista se queda al girar la tablet, para no volver a montar lo de adentro.
	return tablet ? <View style={[styles.flex, wide && styles.row]}>{children}</View> : <>{children}</>;
};

/** Título de una pestaña en pantalla ancha: la barra de arriba ya trae logo y campana. */
export const PageTitle = ({ title, right, onBack }: { title: string; right?: React.ReactNode; onBack?: () => void }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.pageTitle}>
			{onBack && (
				<TouchableOpacity onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Regresar">
					<Ionicons name="arrow-back" size={24} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			)}
			<Text style={[styles.pageTitleText, { color: colors.textPrimaryLight }]}>{title}</Text>
			{right}
		</View>
	);
};

interface DockProps {
	notice: Notice;
	/** Estilo de la barra fija (teléfono y tablet vertical). */
	style?: StyleProp<ViewStyle>;
	/** Encabezado del panel en pantalla ancha. */
	title?: string;
	/** Solo se ve en el panel: acciones o datos que en teléfono ya están en la lista. */
	extra?: React.ReactNode;
	children: React.ReactNode;
}

/** El pie fijo de una pantalla; en pantalla ancha es el panel de resumen de la derecha. */
export const Dock = ({ notice, style, title, extra, children }: DockProps) => {
	const wide = useIsWide();
	const { colors } = useTheme();
	if (!wide) {
		return (
			<StickyFooter notice={notice} style={style}>
				{children}
			</StickyFooter>
		);
	}
	return (
		<ScrollView style={styles.aside} contentContainerStyle={styles.asideContent} keyboardShouldPersistTaps="handled">
			<StickyFooter notice={notice} lifted={false} inset={0} style={[styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
				{!!title && <Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>}
				{children}
				{extra}
			</StickyFooter>
		</ScrollView>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	row: { flexDirection: "row" },
	column: { flex: 1, width: "100%", alignSelf: "center" },
	aside: { width: 360, flexGrow: 0 },
	asideContent: { paddingTop: Spacing.lg, paddingRight: Spacing.lg, paddingBottom: Spacing.lg },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.lg, gap: Spacing.md },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	pageTitle: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
	pageTitleText: { flex: 1, fontSize: FontSize.title, fontWeight: FontWeight.bold },
});
