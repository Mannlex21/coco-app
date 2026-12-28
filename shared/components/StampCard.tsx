import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { StampCardInfo } from "@coco/shared/hooks/supabase/useStampCards";
import { formatMoney } from "@coco/shared/storefront/format";
import { formatLongDate } from "@coco/shared/utils/calendar";
import { countOf } from "@coco/shared/utils/plural";

/** Texto principal y aclaración según lo que lleve juntado. */
export const stampCardText = (card: StampCardInfo) => {
	if (card.reward) {
		const until = card.reward.expiresAt ? ` Vence: ${formatLongDate(new Date(card.reward.expiresAt))}.` : "";
		return { title: `¡Premio listo! ${card.reward.label}`, note: `Úsalo al confirmar tu pedido.${until}` };
	}
	if (!card.active) return { title: "Este negocio ya no da sellos", note: "" };
	const left = card.required - card.stamps;
	return {
		title: `Te ${left === 1 ? "falta" : "faltan"} ${left} para ${card.rewardLabel}`,
		note: card.minPurchase > 0 ? `Un sello por compra de ${formatMoney(card.minPurchase)} o más.` : "Un sello por cada compra.",
	};
};

/** Los círculos de la tarjeta (el último es el regalo) y lo que falta. Sin marco: lo pone quien la usa. */
export const StampCard = ({ card, title = "Tu tarjeta de sellos" }: { card: StampCardInfo; title?: string }) => {
	const { colors } = useTheme();
	const text = stampCardText(card);
	// Con el premio listo y sin sellos nuevos, se ve llena.
	const total = card.required || card.stamps;
	const filled = card.reward && card.stamps === 0 ? total : card.stamps;

	return (
		<View style={styles.wrap} accessible accessibilityLabel={`${title}: ${countOf(filled, "sello")} de ${total}. ${text.title}. ${text.note}`}>
			<View style={styles.head}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
				<Text style={{ color: colors.textSecondaryLight }}>
					{filled} de {total}
				</Text>
			</View>
			<View style={styles.grid}>
				{Array.from({ length: total }, (_, i) => {
					const on = i < filled;
					return (
						<View key={i} style={styles.cell}>
							<View style={[styles.circle, { borderColor: on ? colors.clientBg : colors.borderLight, backgroundColor: on ? colors.clientBg : "transparent" }]}>
								<Ionicons
									name={i === total - 1 ? "gift-outline" : on ? "checkmark" : "ellipse-outline"}
									size={i === total - 1 || on ? 20 : 10}
									color={on ? colors.textOnPrimary : colors.textSecondaryLight}
								/>
							</View>
						</View>
					);
				})}
			</View>
			<View style={styles.foot}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{text.title}</Text>
				{!!text.note && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{text.note}</Text>}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { gap: Spacing.sm },
	head: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm },
	title: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	// Cinco por renglón en cualquier ancho.
	grid: { flexDirection: "row", flexWrap: "wrap", rowGap: Spacing.sm },
	cell: { width: "20%", alignItems: "center" },
	circle: { width: 40, height: 40, borderRadius: BorderRadius.full, borderWidth: 2, alignItems: "center", justifyContent: "center" },
	foot: { gap: 2 },
});
