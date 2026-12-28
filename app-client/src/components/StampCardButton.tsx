import { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SAVE_BUTTON_MAX_WIDTH } from "@coco/shared/components/FloatingSaveButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { StampCard } from "@coco/shared/components/StampCard";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { StampCardInfo } from "@coco/shared/hooks/supabase/useStampCards";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** En pantallas angostas la tarjeta no ocupa la página: un renglón que la abre en una hoja. */
export const StampCardButton = ({ card }: { card: StampCardInfo }) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const [open, setOpen] = useState(false);
	const summary = card.reward ? "¡Premio listo!" : `${card.stamps} de ${card.required}`;

	return (
		<>
			<TouchableOpacity
				onPress={() => setOpen(true)}
				activeOpacity={0.8}
				accessibilityRole="button"
				accessibilityLabel={`Tarjeta de sellos: ${summary}`}
				style={[styles.row, { backgroundColor: colors.surfaceLight, borderColor: card.reward ? colors.clientBg : colors.borderLight }]}
			>
				<Ionicons name="gift-outline" size={20} color={colors.clientBg} />
				<Text style={[styles.label, { color: colors.textPrimaryLight }]} numberOfLines={1}>
					Tarjeta de sellos
				</Text>
				<Text style={{ color: card.reward ? colors.clientBg : colors.textSecondaryLight, fontWeight: FontWeight.bold }}>{summary}</Text>
				<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
			</TouchableOpacity>
			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight, paddingBottom: insets.bottom + Spacing.md }]}>
					<StampCard card={card} />
					<SecondaryButton title="Cerrar" onPress={() => setOpen(false)} />
				</View>
			</AnimatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.lg, marginHorizontal: Spacing.lg, marginTop: Spacing.sm, padding: Spacing.md },
	label: { flex: 1, fontWeight: FontWeight.bold },
	sheet: {
		width: "100%",
		maxWidth: SAVE_BUTTON_MAX_WIDTH,
		alignSelf: "center",
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.md,
	},
});
