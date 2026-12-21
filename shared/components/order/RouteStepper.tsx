import { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface RouteStep {
	key: string;
	/** «Recoger en», «Entregar a»… */
	label: string;
	name?: string;
	address?: string;
	/** Distancia ya formateada («4.5 km»). */
	distance?: string | null;
	/** La parada ya se hizo. */
	done?: boolean;
	/** Contenido propio debajo de la dirección. */
	extra?: React.ReactNode;
}

interface Props {
	steps: RouteStep[];
	/** Parada resaltada (a la que se refieren los botones de contacto). */
	selected?: string;
	onSelect?: (key: string) => void;
}

const DOT = 4;
const GAP = 5;

/** Línea punteada vertical que ocupa el alto disponible. */
const DottedLine = ({ color }: { color: string }) => {
	const [height, setHeight] = useState(0);
	const dots = Math.max(0, Math.floor(height / (DOT + GAP)));
	return (
		<View style={styles.line} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
			{Array.from({ length: dots }, (_, i) => (
				<View key={i} style={[styles.dot, { backgroundColor: color }]} />
			))}
		</View>
	);
};

/** Paradas en orden unidas por una línea punteada, como un stepper vertical. */
export const RouteStepper = ({ steps, selected, onSelect }: Props) => {
	const { colors } = useTheme();
	return (
		<View>
			{steps.map((step, i) => {
				const active = step.key === selected;
				const tone = step.done ? colors.success : active ? colors.textPrimaryLight : colors.textSecondaryLight;
				const last = i === steps.length - 1;
				const body = (
					<View style={[styles.body, !last && styles.bodyGap]}>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{step.label}</Text>
						{!!step.name && <Text style={[styles.name, { color: colors.textPrimaryLight }]}>{step.name}</Text>}
						{!!step.address && <Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>{step.address}</Text>}
						{!!step.distance && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{step.distance}</Text>}
						{step.extra}
					</View>
				);
				return (
					<View key={step.key} style={styles.row}>
						<View style={styles.rail}>
							<Ionicons name={step.done ? "checkmark-circle" : "location"} size={24} color={tone} />
							{!last && <DottedLine color={colors.borderStrong} />}
						</View>
						{onSelect ? (
							<TouchableOpacity style={styles.flex} activeOpacity={0.7} onPress={() => onSelect(step.key)} accessibilityRole="button">
								{body}
							</TouchableOpacity>
						) : (
							<View style={styles.flex}>{body}</View>
						)}
					</View>
				);
			})}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.md },
	flex: { flex: 1 },
	rail: { width: 24, alignItems: "center" },
	line: { flex: 1, marginTop: 4, alignItems: "center", gap: GAP, overflow: "hidden" },
	dot: { width: 2, height: DOT, borderRadius: 1 },
	body: { gap: 2 },
	bodyGap: { paddingBottom: Spacing.lg },
	name: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
