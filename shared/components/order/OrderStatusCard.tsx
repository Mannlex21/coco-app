import { Children } from "react";
import { StyleSheet, View } from "react-native";
import { BorderRadius, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Insignia del estado (cada app tiene la suya: punto + texto). */
	badge: React.ReactNode;
	/** Lo que va a la derecha: la fecha, «hace X min» o la cuenta regresiva. */
	meta?: React.ReactNode;
	/** Lo que explica el estado (espera de confirmación, motivo de la cancelación…); va bajo una línea. */
	children?: React.ReactNode;
}

/**
 * Encabezado del detalle de un pedido en todas las apps: el estado a la izquierda, la fecha o el tiempo a la derecha y, debajo,
 * lo que explica ese estado. Misma tarjeta con borde que el resto de la pantalla.
 */
export const OrderStatusCard = ({ badge, meta, children }: Props) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<View style={styles.row}>
				{badge}
				{meta}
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
