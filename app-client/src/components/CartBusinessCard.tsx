import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	business?: Business | null;
	loading?: boolean;
	isService: boolean;
	/** Con él, al tocar la tarjeta se abre la tienda. */
	onPress?: () => void;
	/** Con él se muestra el icono para vaciar el carrito. */
	onClear?: () => void;
}

/** La tienda del carrito: la misma tarjeta en «Tu carrito» y «Confirmar pedido». */
export const CartBusinessCard = ({ business, loading, isService, onPress, onClear }: Props) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<TouchableOpacity
				style={styles.link}
				disabled={!onPress}
				onPress={onPress}
				activeOpacity={0.7}
				accessibilityRole={onPress ? "button" : undefined}
				accessibilityLabel={onPress ? "Abrir la tienda para agregar más" : undefined}
			>
				<BusinessImage kind="logo" uri={business?.logoUrl} style={styles.logo} />
				<View style={styles.info}>
					{loading ? (
						<ActivityIndicator color={colors.clientBg} />
					) : (
						<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
							{business?.name ?? "Tu pedido"}
						</Text>
					)}
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						{isService ? "Servicios por agendar" : "Productos"}
					</Text>
				</View>
			</TouchableOpacity>
			{onClear && (
				<TouchableOpacity onPress={onClear} hitSlop={8} accessibilityRole="button" accessibilityLabel="Vaciar carrito">
					<Ionicons name="trash-outline" size={22} color={colors.error} />
				</TouchableOpacity>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	card: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		padding: Spacing.md,
		borderWidth: StyleSheet.hairlineWidth,
		borderRadius: BorderRadius.lg,
	},
	link: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.md },
	logo: { width: 48, height: 48, borderRadius: BorderRadius.md, overflow: "hidden" },
	info: { flex: 1 },
	name: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
