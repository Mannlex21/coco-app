import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Tarjeta del detalle de un pedido: del mismo color que la pantalla, separada solo por el borde. */
export const OrderCard = ({ title, subtitle, children, tinted }: { title?: string; subtitle?: string; children: React.ReactNode; tinted?: boolean }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }, tinted && styles.clip]}>
			{!!title && (
				<View>
					<Text style={[styles.title, { color: colors.textSecondaryLight }]}>{title}</Text>
					{!!subtitle && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{subtitle}</Text>}
				</View>
			)}
			{children}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { padding: Spacing.md, gap: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg },
	clip: { overflow: "hidden" },
	title: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, textTransform: "uppercase", letterSpacing: 0.5 },
});
