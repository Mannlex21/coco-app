import {
	View,
	Image,
	Linking,
	TouchableOpacity,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import * as ImagePicker from "expo-image-picker";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { usePrivateMediaUrl } from "@coco/shared/hooks/supabase/usePrivateMediaUrl";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PrimaryButton } from "@coco/shared/components";
import { formatMoney } from "@/screens/Orders/orderUi";
import { formatDateTimeIn } from "@coco/shared/utils/calendar";

interface Props {
	order: Order;
	loading: boolean;
	/** Recibe la foto del comprobante de la transferencia de devolución. */
	onConfirm: (evidenceUri: string) => void;
}

/** Estado del apartado (cita) o anticipo (encargo) de un pedido cancelado: por devolver (con comprobante), devuelto o perdido. */
export const RefundCard = ({ order, loading, onConfirm }: Props) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const evidenceUrl = usePrivateMediaUrl(order.refundEvidenceUrl);
	if (!order.depositRefund) return null;
	const word = order.fulfillment === "service" ? "apartado" : "anticipo";

	const pickEvidence = async () => {
		const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
		if (!picked.canceled) onConfirm(picked.assets[0].uri);
	};

	const due =
		order.depositRefundDueAt && formatDateTimeIn(order.depositRefundDueAt, { day: "numeric", month: "short" }, timezone);

	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<Text style={[styles.title, { color: colors.textSecondaryLight }]}>DEVOLUCIÓN DEL {word.toUpperCase()}</Text>
			{order.depositRefund === "pending" && (
				<>
					<Text style={[styles.strong, { color: colors.warning }]}>
						Debes devolver {formatMoney(order.depositAmount)}
					</Text>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Transfiérelo a tu cliente (pídele su cuenta por teléfono: {order.clientPhone || "sin teléfono"}) y sube
						el comprobante{due ? ` antes del ${due}` : ""}. Si no lo haces, el cliente puede reportarte y la
						plataforma puede sancionar o suspender tu negocio.
					</Text>
					<PrimaryButton title="Subir comprobante y confirmar" loading={loading} onPress={pickEvidence} />
				</>
			)}
			{order.depositRefund === "refunded" && (
				<>
					<Text style={[styles.strong, { color: colors.success }]}>
						{word === "apartado" ? "Apartado" : "Anticipo"} devuelto ({formatMoney(order.depositAmount)})
					</Text>
					{!!evidenceUrl && (
						<TouchableOpacity onPress={() => Linking.openURL(evidenceUrl)} activeOpacity={0.8}>
							<Image source={{ uri: evidenceUrl }} style={styles.evidence} />
						</TouchableOpacity>
					)}
				</>
			)}
			{order.depositRefund === "forfeited" && (
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					El cliente canceló con poca anticipación: conservas el {word} de {formatMoney(order.depositAmount)}.
				</Text>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.sm },
	title: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, letterSpacing: 0.5 },
	strong: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	evidence: { width: "100%", height: 160, borderRadius: 8 },
});
