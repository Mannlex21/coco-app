import { StyleSheet, View } from "react-native";
import { OrderCard } from "@coco/shared/components/order/OrderCard";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface SummaryRow {
	label: string;
	value: string;
	bold?: boolean;
	/** Color del valor (por ejemplo, un descuento en verde). */
	tone?: "success" | "error";
}

interface Highlight {
	label: string;
	value: string;
	/** Explicación corta bajo el renglón. */
	caption?: string;
	tone?: "warning" | "success" | "info";
}

/** «Resumen de pago»: renglones de concepto y valor y, abajo, el renglón que importa (cobrar, total…) sobre fondo suave. */
export const PaymentSummaryCard = ({ rows, highlight, title = "Resumen de pago", children }: { rows: (SummaryRow | false | null | undefined)[]; highlight?: Highlight; title?: string; children?: React.ReactNode }) => {
	const { colors } = useTheme();
	const tint = { warning: colors.warningLight, success: colors.successLight, info: colors.infoLight }[highlight?.tone ?? "warning"];
	return (
		<OrderCard title={title} tinted>
			<View style={styles.rows}>
				{rows
					.filter((r): r is SummaryRow => !!r)
					.map((r) => (
						<View key={r.label} style={styles.row}>
							<Text style={{ flex: 1, color: r.bold ? colors.textPrimaryLight : colors.textSecondaryLight, fontSize: FontSize.lg, fontWeight: r.bold ? FontWeight.bold : FontWeight.regular }}>{r.label}</Text>
							<Text style={{ color: r.tone ? colors[r.tone] : colors.textPrimaryLight, fontSize: FontSize.lg, fontWeight: r.bold ? FontWeight.bold : FontWeight.regular }}>{r.value}</Text>
						</View>
					))}
			</View>
			{children}
			{highlight && (
				<View style={[styles.highlight, { backgroundColor: tint }]}>
					<View style={styles.row}>
						<Text style={[styles.highlightText, { color: colors.textPrimaryLight, flex: 1 }]}>{highlight.label}</Text>
						<Text style={[styles.highlightText, { color: colors.textPrimaryLight }]}>{highlight.value}</Text>
					</View>
					{!!highlight.caption && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{highlight.caption}</Text>}
				</View>
			)}
		</OrderCard>
	);
};

const styles = StyleSheet.create({
	rows: { gap: Spacing.sm },
	row: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.md },
	// Ocupa todo el ancho de la tarjeta (anula su relleno) y llega hasta el borde de abajo.
	highlight: { marginHorizontal: -Spacing.md, marginBottom: -Spacing.md, padding: Spacing.md, gap: 2 },
	highlightText: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
});
