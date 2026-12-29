import { Ionicons } from "@expo/vector-icons";
import {
	View,
	TouchableOpacity,
	StyleSheet,
	ActivityIndicator,
	ViewStyle,
	TextStyle,
} from "react-native";
import { Text, fitButtonText } from "@coco/shared/components/Typography";
import { BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";

/** En tablet el botón no se estira más que esto. */
export const BUTTON_MAX_WIDTH = 420;

interface PrimaryButtonProps {
	title: string;
	/** Texto fijo en el borde izquierdo (ej. una cuenta regresiva); el título sigue centrado. */
	leftLabel?: string;
	/** Texto fijo en el borde derecho (ej. un monto). */
	rightLabel?: string;
	/** Ícono que acompaña a `leftLabel`. */
	leftIcon?: React.ComponentProps<typeof Ionicons>["name"];
	/** Ícono junto al título. */
	icon?: React.ComponentProps<typeof Ionicons>["name"];
	onPress: () => void;
	loading?: boolean;
	disabled?: boolean;
	style?: ViewStyle;
	textStyle?: TextStyle;
	marginBottom?: number;
}

export const PrimaryButton: React.FC<PrimaryButtonProps> = ({
	title,
	leftLabel,
	leftIcon,
	icon,
	rightLabel,
	onPress,
	loading = false,
	disabled = false,
	style,
	textStyle,
	marginBottom = 0,
}) => {
	const { colors } = useTheme();
	const accent = useRoleColor();

	const isInteractionDisabled = loading || disabled;
	// Los botones rojos (cancelar, borrar) y los neutros fuertes (cocina) llevan su propia letra.
	const background = StyleSheet.flatten(style)?.backgroundColor;
	const onColor = background === colors.error ? colors.textOnStrong : background === colors.textPrimaryLight ? colors.surfaceLight : colors.textOnPrimary;

	return (
		<TouchableOpacity
			style={[
				styles.btn,
				{
					backgroundColor: accent,
					marginBottom: marginBottom,
				},
				isInteractionDisabled && styles.disabled,
				style,
			]}
			onPress={onPress}
			disabled={isInteractionDisabled}
			activeOpacity={0.8}
		>
			{loading ? (
				<ActivityIndicator size="small" color={onColor} />
			) : (
				<View style={styles.content}>
					{icon ? <Ionicons name={icon} size={18} color={onColor} /> : null}
					<Text {...fitButtonText(title)} style={[styles.btnText, styles.title, { color: onColor }, textStyle]}>{title}</Text>
				</View>
			)}
			{leftLabel && !loading ? (
				<View style={styles.left}>
					{leftIcon ? (
						<Ionicons name={leftIcon} size={16} color={onColor} />
					) : null}
					<Text style={[styles.btnText, { color: onColor }]}>
						{leftLabel}
					</Text>
				</View>
			) : null}
			{rightLabel && !loading ? (
				<Text
					style={[
						styles.btnText,
						styles.right,
						{ color: onColor },
					]}
				>
					{rightLabel}
				</Text>
			) : null}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	btn: {
		paddingHorizontal: 16,
		paddingVertical: 6, // 2 líneas de 18 caben en 48: el botón no cambia de alto
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
		minHeight: 48,
		// En tablet no se estira a todo el ancho: ocupa lo que haya hasta el tope y queda centrado.
		width: "100%",
		maxWidth: BUTTON_MAX_WIDTH,
		alignSelf: "center",
	},
	disabled: {
		opacity: 0.6,
	},
	content: { flexDirection: "row", alignItems: "center", gap: 8 },
	title: { flexShrink: 1 },
	right: { position: "absolute", right: 16 },
	left: {
		position: "absolute",
		left: 16,
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
	},
	btnText: {
		textAlign: "center", // si el título se parte en dos líneas, ambas quedan centradas
		fontWeight: FontWeight.semibold,
		fontSize: 15,
		lineHeight: 18,
	},
});
