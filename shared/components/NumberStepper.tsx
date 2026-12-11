import {
	View,
	StyleSheet,
	TouchableOpacity,
	ViewStyle,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

interface Props {
	label: string;
	description?: string;
	value: number;
	min: number;
	max: number;
	onChange: (value: number) => void;
	disabled?: boolean;
	/** Ajustes del contenedor (p. ej. quitar el margen superior dentro de una cuadrícula de tarjetas). */
	style?: ViewStyle;
}

/** Selector numérico con − y + (ej. límite de pedidos a la vez). */
export const NumberStepper = ({
	label,
	description,
	value,
	min,
	max,
	onChange,
	disabled,
	style,
}: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();

	const button = (icon: "remove" | "add", next: number, off: boolean) => (
		<TouchableOpacity
			onPress={() => onChange(next)}
			disabled={off || disabled}
			style={[
				styles.button,
				{ borderColor: accent, opacity: off || disabled ? 0.35 : 1 },
			]}
			hitSlop={6}
		>
			<Ionicons name={icon} size={20} color={accent} />
		</TouchableOpacity>
	);

	return (
		<View
			style={[
				styles.container,
				{
					backgroundColor: colors.surfaceLight,
					borderColor: colors.borderLight,
				},
				style,
			]}
		>
			<View style={{ flex: 1 }}>
				<Text style={[styles.label, { color: colors.textPrimaryLight }]}>
					{label}
				</Text>
				{description ? (
					<Text style={[styles.description, { color: colors.textSecondaryLight }]}>
						{description}
					</Text>
				) : null}
			</View>
			<View style={styles.controls}>
				{button("remove", value - 1, value <= min)}
				<Text style={[styles.value, { color: colors.textPrimaryLight }]}>
					{value}
				</Text>
				{button("add", value + 1, value >= max)}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	container: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		marginTop: Spacing.lg,
	},
	label: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	description: { fontSize: FontSize.sm, marginTop: 2 },
	controls: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	button: {
		width: 34,
		height: 34,
		borderRadius: BorderRadius.full,
		borderWidth: 1.5,
		alignItems: "center",
		justifyContent: "center",
	},
	value: {
		minWidth: 24,
		textAlign: "center",
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
	},
});
