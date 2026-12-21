import { ReactNode } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Caja con borde que agrupa filas de menú (estilo de la página «Más» de app-admin). */
export const MenuCard = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }, style]}>
			{children}
		</View>
	);
};

/** Título pequeño en mayúsculas sobre una caja. */
export const MenuSectionTitle = ({ children }: { children: string }) => {
	const { colors } = useTheme();
	return <Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>{children}</Text>;
};

interface RowProps {
	title: string;
	subtitle?: string;
	/** Ícono (o cualquier elemento) a la izquierda. */
	leading?: ReactNode;
	/** Contenido a la derecha (un switch, un texto…). Sin él y con `onPress` se ve la flecha. */
	right?: ReactNode;
	onPress?: () => void;
	/** Última fila de la caja: sin línea inferior. */
	last?: boolean;
	/** Color del título (p. ej. rojo en acciones destructivas). */
	titleColor?: string;
}

export const MenuRow = ({ title, subtitle, leading, right, onPress, last, titleColor }: RowProps) => {
	const { colors } = useTheme();
	return (
		<Pressable
			onPress={onPress}
			disabled={!onPress}
			style={({ pressed }) => [
				styles.row,
				{ borderBottomColor: colors.borderLight, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth },
				pressed && { backgroundColor: colors.inputBg },
			]}
		>
			{leading}
			<View style={styles.rowText}>
				<Text style={[styles.rowTitle, { color: titleColor ?? colors.textPrimaryLight }]} numberOfLines={1}>
					{title}
				</Text>
				{!!subtitle && (
					<Text style={[styles.rowSub, { color: colors.textSecondaryLight }]} numberOfLines={2}>
						{subtitle}
					</Text>
				)}
			</View>
			{right}
			{onPress && !right && <Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />}
		</Pressable>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, paddingHorizontal: Spacing.md, paddingVertical: 0, gap: 0 },
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		textTransform: "uppercase",
		letterSpacing: 1,
	},
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingVertical: Spacing.md },
	rowText: { flex: 1, gap: 2 },
	rowTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
	rowSub: { fontSize: FontSize.md },
});
