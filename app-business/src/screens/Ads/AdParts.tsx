import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export const Card = ({ children }: { children: React.ReactNode }) => {
	const { colors } = useTheme();
	return <View style={[styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>{children}</View>;
};

export const Line = ({ label, value }: { label: string; value: string }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.line}>
			<Text style={[styles.text, styles.flex, { color: colors.textSecondaryLight }]}>{label}</Text>
			<Text style={[styles.text, styles.bold, { color: colors.textPrimaryLight }]}>{value}</Text>
		</View>
	);
};

export const Figures = ({ items }: { items: [string, string | number][] }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.figures}>
			{items.map(([label, value]) => (
				<View key={label} style={styles.figure}>
					<Text style={[styles.small, { color: colors.textSecondaryLight }]}>{label}</Text>
					<Text style={[styles.big, { color: colors.textPrimaryLight }]}>{value}</Text>
				</View>
			))}
		</View>
	);
};

export const Note = ({ children, warning }: { children: React.ReactNode; warning?: boolean }) => {
	const { colors } = useTheme();
	return <Text style={[styles.small, { color: warning ? colors.warning : colors.textSecondaryLight }]}>{children}</Text>;
};

/** Mientras llega la información de la base. */
export const Waiting = ({ failed, onRetry }: { failed: boolean; onRetry: () => void }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.center}>
			{failed ? (
				<>
					<Note>No se pudo cargar.</Note>
					<SecondaryButton title="Reintentar" onPress={onRetry} />
				</>
			) : (
				<ActivityIndicator color={colors.textSecondaryLight} />
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	line: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	flex: { flex: 1 },
	text: { fontSize: FontSize.md },
	bold: { fontWeight: FontWeight.bold },
	figures: { flexDirection: "row", flexWrap: "wrap", rowGap: Spacing.sm },
	// Tres por renglón caben en teléfono.
	figure: { width: "33.3%" },
	small: { fontSize: FontSize.sm },
	big: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	center: { flex: 1, alignItems: "center", justifyContent: "center", gap: Spacing.md, padding: Spacing.lg },
});
