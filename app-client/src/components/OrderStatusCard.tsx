import { Children } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatDateTime } from "@/utils/orderUi";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";

/**
 * Encabezado del detalle del pedido: el estado a la izquierda, la fecha a la derecha y, debajo, lo que explica ese estado
 * (espera de confirmación, motivo de la cancelación…). Misma tarjeta con borde que el resto de la pantalla.
 */
export const OrderStatusCard = ({ order, children }: { order: Order; children?: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<View style={styles.row}>
				<OrderStatusBadge order={order} />
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{formatDateTime(order.createdAt)}</Text>
			</View>
			{Children.toArray(children).length > 0 && (
				<>
					<View style={[styles.divider, { backgroundColor: colors.borderLight }]} />
					<View style={styles.notes}>{children}</View>
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { padding: Spacing.md, gap: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.md },
	divider: { height: StyleSheet.hairlineWidth },
	notes: { gap: Spacing.sm },
});
