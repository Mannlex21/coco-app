import { StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { RouteStepper, type RouteStep } from "./order/RouteStepper";
import { Text } from "./Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "../config/theme";
import { useTheme } from "../hooks/useTheme";
import type { ErrandStop, ErrandTrip } from "../hooks/useErrandTrip";

/** Nombre de una parada según quién la mira. */
export const stopTitle = (stop: ErrandStop, viewer: "client" | "driver") =>
	stop.place === "place" ? "Lugar" : viewer === "client" ? "Tu dirección" : "Con el cliente";

/** Paradas del mandado en orden, como stepper y con la actual resaltada. `onRoute` abre el mapa (repartidor). */
export const ErrandStops = ({ trip, viewer, onRoute }: { trip: ErrandTrip; viewer: "client" | "driver"; onRoute?: (address: string) => void }) => {
	const { colors } = useTheme();
	const current = trip.started_at ? trip.stops.find((s) => !s.done)?.position : undefined;

	const steps: RouteStep[] = trip.stops.map((stop, i) => ({
		key: String(stop.position),
		label: `Parada ${i + 1}`,
		name: stopTitle(stop, viewer),
		address: stop.address ?? undefined,
		done: stop.done,
		extra:
			onRoute && !!stop.address && !stop.done ? (
				<TouchableOpacity
					style={[styles.route, { backgroundColor: colors.infoLight }]}
					onPress={() => onRoute(stop.address!)}
					accessibilityRole="button"
					accessibilityLabel="Cómo llegar"
				>
					<Ionicons name="navigate-outline" size={16} color={colors.info} />
					<Text style={{ color: colors.info, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>Cómo llegar</Text>
				</TouchableOpacity>
			) : undefined,
	}));
	return <RouteStepper steps={steps} selected={current === undefined ? undefined : String(current)} />;
};

const styles = StyleSheet.create({
	route: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, alignSelf: "flex-start", marginTop: Spacing.xs, paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: BorderRadius.md },
});
