import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useOrderCountdown } from "@/screens/Orders/useOrderCountdown";
import { formatCountdown } from "@/screens/Orders/orderUi";

const URGENT_MS = 60_000;

/** "Responde en 6:30". Rojo en el último minuto; "Vencido" al llegar a cero. */
export const OrderCountdown = ({ expiresAt }: { expiresAt?: Date }) => {
	const { colors } = useTheme();
	const remaining = useOrderCountdown(expiresAt);

	if (remaining === null) return null;

	const expired = remaining <= 0;
	const color =
		expired || remaining <= URGENT_MS ? colors.error : colors.warning;

	return (
		<View style={styles.row}>
			<Ionicons name="time-outline" size={14} color={color} />
			<Text style={[styles.text, { color }]}>
				{expired
					? "Vencido"
					: `Responde en ${formatCountdown(remaining)}`}
			</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: 4 },
	text: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
