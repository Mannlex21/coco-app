import { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useCatalogs } from "@coco/shared/hooks/supabase";
import type { DriverOrder } from "@/hooks/useDriverStore";
import { formatCountdown } from "@/utils/countdown";
import { etaMinutes } from "@/utils/geo";

/** Distancia/tiempo estimado del trayecto y cuenta regresiva de una oferta. */
export const OfferInfo = ({ order }: { order: DriverOrder }) => {
	const { vehicleLabel } = useCatalogs();
	const { colors } = useTheme();
	const expiresAt = order.offerExpiresAt?.getTime();
	const [now, setNow] = useState(Date.now());

	useEffect(() => {
		if (!expiresAt) return;
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, [expiresAt]);

	const km = order.deliveryDistanceKm;
	const remaining = expiresAt ? expiresAt - now : null;
	if (km === undefined && remaining === null && !order.minVehicle) return null;

	return (
		<View style={styles.row}>
			{km !== undefined && (
				<View style={styles.item}>
					<Ionicons name="navigate-outline" size={14} color={colors.textSecondaryLight} />
					<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
						{km} km · ~{etaMinutes(km)} min al cliente
					</Text>
				</View>
			)}
			{order.minVehicle && (
				<View style={styles.item}>
					<Ionicons name="car-outline" size={14} color={colors.textSecondaryLight} />
					<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
						Requiere {vehicleLabel(order.minVehicle).toLowerCase()} o mayor
					</Text>
				</View>
			)}
			{remaining !== null && (
				<View style={styles.item}>
					<Ionicons
						name="timer-outline"
						size={14}
						color={remaining < 20_000 ? colors.error : colors.driverBg}
					/>
					<Text
						style={[
							styles.text,
							{
								color: remaining < 20_000 ? colors.error : colors.driverBg,
								fontWeight: FontWeight.bold,
							},
						]}
					>
						{formatCountdown(remaining)}
					</Text>
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
	item: { flexDirection: "row", alignItems: "center", gap: 4 },
	text: { fontSize: FontSize.xs },
});
