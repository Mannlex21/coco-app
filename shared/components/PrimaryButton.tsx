import { Ionicons } from "@expo/vector-icons";
import {
	View,
	TouchableOpacity,
	StyleSheet,
	ActivityIndicator,
	ViewStyle,
	TextStyle,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";

interface PrimaryButtonProps {
	title: string;
	/** Texto fijo en el borde izquierdo (ej. una cuenta regresiva); el título sigue centrado. */
	leftLabel?: string;
	/** Texto fijo en el borde derecho (ej. un monto). */
	rightLabel?: string;
	/** Ícono que acompaña a `leftLabel`. */
	leftIcon?: React.ComponentProps<typeof Ionicons>["name"];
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
				<ActivityIndicator size="small" color={colors.textOnPrimary} />
			) : (
				<Text
					style={[
						styles.btnText,
						{ color: colors.textOnPrimary },
						textStyle,
					]}
				>{title}</Text>
			)}
			{leftLabel && !loading ? (
				<View style={styles.left}>
					{leftIcon ? (
						<Ionicons name={leftIcon} size={16} color={colors.textOnPrimary} />
					) : null}
					<Text style={[styles.btnText, { color: colors.textOnPrimary }]}>
						{leftLabel}
					</Text>
				</View>
			) : null}
			{rightLabel && !loading ? (
				<Text
					style={[
						styles.btnText,
						styles.right,
						{ color: colors.textOnPrimary },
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
		paddingVertical: 12,
		borderRadius: BorderRadius.md,
		alignItems: "center",
		justifyContent: "center",
		minHeight: 48,
		// En tablet no se estira a todo el ancho: ocupa lo que haya hasta el tope y queda centrado.
		width: "100%",
		maxWidth: 420,
		alignSelf: "center",
	},
	disabled: {
		opacity: 0.6,
	},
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
	},
});
