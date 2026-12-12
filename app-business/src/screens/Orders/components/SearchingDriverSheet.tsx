import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "@/screens/Orders/orderUi";

interface Props {
	visible: boolean;
	/** Milisegundos que faltan para que termine la espera. */
	remainingMs: number;
	offeredCount: number;
	price: number;
	onClose: () => void;
}

const clock = (ms: number) => {
	const total = Math.max(Math.ceil(ms / 1000), 0);
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** Mientras dura la espera de la oferta no se reparte de otra forma: aquí se ve cuánto falta. */
export const SearchingDriverSheet = ({ visible, remainingMs, offeredCount, price, onClose }: Props) => {
	const { colors } = useTheme();
	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<ActivityIndicator color={colors.businessBg} />
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Buscando repartidor</Text>
				<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
					Ofreciste el pedido a {offeredCount} repartidor{offeredCount === 1 ? "" : "es"} independiente
					{offeredCount === 1 ? "" : "s"} por {formatMoney(price)}; el primero que acepte se queda con él.
				</Text>
				<Text style={[styles.clock, { color: colors.textPrimaryLight }]}>{clock(remainingMs)}</Text>
				<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
					Mientras esperas no puedes repartirlo de otra forma. Si nadie lo acepta, podrás ofrecerlo de nuevo.
				</Text>
				<SecondaryButton title="Cerrar" onPress={onClose} />
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
		alignItems: "center",
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	text: { fontSize: FontSize.sm, textAlign: "center" },
	clock: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
});
