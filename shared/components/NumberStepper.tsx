import { Stepper } from "@coco/shared/components/Stepper";
import {
	View,
	StyleSheet,
	ViewStyle,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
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
			<Stepper
				value={value}
				onMinus={() => onChange(value - 1)}
				onPlus={() => onChange(value + 1)}
				minusDisabled={value <= min}
				plusDisabled={value >= max}
				disabled={disabled}
			/>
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
});
