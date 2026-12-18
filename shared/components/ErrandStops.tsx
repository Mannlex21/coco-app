import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./Typography";
import { FontSize, FontWeight, Spacing } from "../config/theme";
import { useTheme } from "../hooks/useTheme";
import type { ErrandStop, ErrandTrip } from "../hooks/useErrandTrip";

/** Nombre de una parada según quién la mira. */
export const stopTitle = (stop: ErrandStop, viewer: "client" | "driver") =>
	stop.place === "place" ? "Lugar" : viewer === "client" ? "Tu dirección" : "Con el cliente";

/** Paradas del mandado en orden, con la actual resaltada. `onRoute` abre el mapa (repartidor). */
export const ErrandStops = ({ trip, viewer, onRoute }: { trip: ErrandTrip; viewer: "client" | "driver"; onRoute?: (address: string) => void }) => {
	const { colors } = useTheme();
	const current = trip.started_at ? trip.stops.find((s) => !s.done)?.position : undefined;

	return (
		<View>
			{trip.stops.map((stop, i) => {
				const active = stop.position === current;
				const tone = stop.done ? colors.success : active ? (viewer === "client" ? colors.clientBg : colors.driverBg) : colors.textSecondaryLight;
				return (
					<View key={stop.position} style={styles.row}>
						<View style={styles.rail}>
							<Ionicons name={stop.done ? "checkmark-circle" : active ? "radio-button-on" : "ellipse-outline"} size={20} color={tone} />
							{i < trip.stops.length - 1 && <View style={[styles.line, { backgroundColor: colors.borderLight }]} />}
						</View>
						<View style={styles.body}>
							<Text style={{ color: tone, fontSize: FontSize.xs, fontWeight: FontWeight.bold }}>
								{i + 1}. {stopTitle(stop, viewer)}
							</Text>
							{!!stop.address && <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm }}>{stop.address}</Text>}
						</View>
						{onRoute && !!stop.address && !stop.done && (
							<TouchableOpacity onPress={() => onRoute(stop.address!)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cómo llegar">
								<Ionicons name="navigate-circle-outline" size={28} color={colors.driverBg} />
							</TouchableOpacity>
						)}
					</View>
				);
			})}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.sm },
	rail: { alignItems: "center", width: 20 },
	line: { flex: 1, width: 2, marginVertical: 2 },
	body: { flex: 1, paddingBottom: Spacing.sm },
});
