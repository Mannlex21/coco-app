import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { passwordStrength } from "@coco/shared/utils/password";

/** Barras Débil / Media / Fuerte bajo una contraseña nueva. */
export const PasswordStrength = ({ password }: { password: string }) => {
	const { colors } = useTheme();
	const strength = passwordStrength(password);
	const level = [
		{ label: "Débil", tone: colors.error },
		{ label: "Media", tone: colors.warning },
		{ label: "Fuerte", tone: colors.success },
	][strength - 1];

	return (
		<View style={styles.strength} accessibilityLiveRegion="polite">
			<View style={styles.bars}>
				{[1, 2, 3].map((n) => (
					<View key={n} style={[styles.bar, { backgroundColor: level && n <= strength ? level.tone : colors.inputBg }]} />
				))}
			</View>
			{level && <Text style={[styles.level, { color: level.tone }]}>{level.label}</Text>}
		</View>
	);
};

const styles = StyleSheet.create({
	strength: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, minHeight: 18 },
	bars: { flex: 1, flexDirection: "row", gap: Spacing.xs },
	bar: { flex: 1, height: 6, borderRadius: 3 },
	level: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
