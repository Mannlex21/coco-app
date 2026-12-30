import { StyleSheet, View } from "react-native";
import { lineUnits } from "@coco/shared/core/productOptions";
import { OrderCard } from "@coco/shared/components/order/OrderCard";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { countOf } from "@coco/shared/utils/plural";

export interface OrderLine {
	id: string;
	quantity: number;
	name: string;
	/** Por peso o medida: se muestra en vez de la cantidad. */
	measured?: { amount: string; name: string };
	/** Precio ya formateado; sin él no se muestra. */
	price?: string;
	modifiers?: string[];
	note?: string | null;
	/** Contenido propio bajo el artículo (instrucciones, adjuntos…). */
	extra?: React.ReactNode;
}

/** «Productos» del pedido: cantidad, nombre, extras y precio, una línea por artículo. */
export const OrderItemsCard = ({ items, title = "Productos", alcohol, children }: { items: OrderLine[]; title?: string; /** El pedido lleva alcohol. */ alcohol?: boolean; children?: React.ReactNode }) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const count = items.reduce((n, i) => n + lineUnits(i.quantity, i.measured), 0);
	return (
		<OrderCard title={title} subtitle={countOf(count, "artículo", "artículos")}>
			{alcohol && (
				<Text style={{ color: colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
					Lleva alcohol: entrégalo solo a un mayor de 18 años y pide su identificación.
				</Text>
			)}
			<View>
				{items.map((item, i) => (
					<View key={item.id} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight }]}>
						<Text style={[styles.qty, { color: accent }]}>{item.measured?.amount ?? `${item.quantity}×`}</Text>
						<View style={styles.flex}>
							<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg }}>{item.measured?.name ?? item.name}</Text>
							{item.modifiers?.map((m, k) => (
								<Text key={k} style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									+ {m}
								</Text>
							))}
							{!!item.note && <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm, fontStyle: "italic" }}>“{item.note}”</Text>}
							{item.extra}
						</View>
						{!!item.price && <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg, fontWeight: FontWeight.medium }}>{item.price}</Text>}
					</View>
				))}
			</View>
			{children}
		</OrderCard>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	row: { flexDirection: "row", gap: Spacing.sm, paddingVertical: Spacing.md },
	qty: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold, minWidth: 28 },
});
