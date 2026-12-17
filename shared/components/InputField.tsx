import {
	View,
	StyleSheet,
	Pressable,
	TextInputProps,
	StyleProp,
	ViewStyle,
	} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	Colors,
	BorderRadius,
	FontSize,
	FontWeight,
} from "@coco/shared/config/theme";
import { memo, useState, type Ref } from "react";
import type { InputHandle } from "@coco/shared/hooks/useFormKeys";

interface InputFieldProps extends TextInputProps {
	label: string;
	showLabel?: boolean;
	/** Mensaje de validación: se muestra bajo el campo (con borde de error) en vez de un diálogo. */
	error?: string | null;
	/** Solo multilínea: alto para este número de líneas visibles (sin él, el alto fijo de 100 px). */
	lines?: number;
	containerStyle?: StyleProp<ViewStyle>;
	ref?: Ref<InputHandle>;
}

const LINE_HEIGHT = 22;
const MULTILINE_PADDING = 12;

/** Alto de un campo multilínea con `lines` líneas visibles (mismo cálculo que `InputField lines`). */
export const multilineHeight = (lines: number) => lines * LINE_HEIGHT + MULTILINE_PADDING * 2;

export const InputField = memo(
	({
		label,
		value,
		onChangeText,
		placeholder,
		multiline = false,
		editable = true,
		showLabel = true,
		error,
		lines,
		containerStyle,
		style,
		...props
	}: InputFieldProps) => {
		const { isDark } = useTheme();
		const [revealed, setRevealed] = useState(false);
		const isSecret = !!props.secureTextEntry;

		const activeColors = isDark ? Colors.dark : Colors.light;

		const textColor = activeColors.textPrimaryLight;
		const subTextColor = activeColors.textSecondaryLight;
		const inputBgColor = activeColors.inputBg;
		const errorColor = activeColors.error;

		const showFakePlaceholder = !multiline && !value;
		const height = multiline ? (lines ? multilineHeight(lines) : 100) : 48;

		return (
			<View style={[styles.container, containerStyle]}>
				{showLabel && (
					<Text style={[styles.label, { color: subTextColor }]}>
						{label}
					</Text>
				)}

				<View style={styles.inputWrapper}>
					{showFakePlaceholder && (
						<Text
							style={[
								styles.fakePlaceholder,
								{ color: subTextColor },
							]}
							numberOfLines={1}
							ellipsizeMode="tail"
						>
							{placeholder}
						</Text>
					)}

					<TextInput
						style={[
							styles.input,
							{
								color: textColor,
								backgroundColor: inputBgColor,
								height,
								textAlignVertical: multiline ? "top" : "center",
								paddingTop: multiline ? MULTILINE_PADDING : 14,
								paddingBottom: multiline ? MULTILINE_PADDING : 14,
								minHeight: height,
								...(multiline && lines ? { lineHeight: LINE_HEIGHT } : null),
								paddingRight: isSecret ? 48 : 16,
								...(error ? { borderWidth: 1, borderColor: errorColor } : null),
							},
							style,
						]}
						placeholder={multiline ? placeholder : ""}
						placeholderTextColor={subTextColor}
						value={value}
						onChangeText={onChangeText}
						multiline={multiline}
						editable={editable}
						{...props}
						secureTextEntry={isSecret && !revealed}
					/>
					{isSecret && (
						<Pressable
							onPress={() => setRevealed((v) => !v)}
							style={styles.eye}
							hitSlop={8}
							accessibilityRole="button"
							accessibilityLabel={revealed ? "Ocultar contraseña" : "Mostrar contraseña"}
						>
							<Ionicons name={revealed ? "eye-off-outline" : "eye-outline"} size={20} color={subTextColor} />
						</Pressable>
					)}
				</View>
				{!!error && (
					<Text style={[styles.error, { color: errorColor }]} accessibilityLiveRegion="polite">
						{error}
					</Text>
				)}
			</View>
		);
	},
);

const styles = StyleSheet.create({
	container: {
		margin: 5,
	},
	label: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.semibold,
		marginBottom: 6,
		marginTop: 10,
	},
	inputWrapper: {
		position: "relative",
		justifyContent: "center",
	},
	input: {
		borderRadius: BorderRadius.md,
		paddingHorizontal: 16,
		fontSize: FontSize.md,
			},
	error: { fontSize: FontSize.sm, marginTop: 4, marginLeft: 4, lineHeight: FontSize.sm + 5 },
	eye: { position: "absolute", top: 0, right: 0, width: 48, height: 48, alignItems: "center", justifyContent: "center" },
	fakePlaceholder: {
		position: "absolute",
		left: 16,
		top: 14,
		fontSize: FontSize.md,
		zIndex: 1,
		pointerEvents: "none",
	},
});

InputField.displayName = "InputField";
