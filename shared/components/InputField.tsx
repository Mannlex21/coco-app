import {
	View,
	StyleSheet,
	TextInputProps,
} from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	Colors,
	BorderRadius,
	FontSize,
	FontWeight,
} from "@coco/shared/config/theme";
import { memo } from "react";

interface InputFieldProps extends TextInputProps {
	label: string;
	showLabel?: boolean;
}

export const InputField = memo(
	({
		label,
		value,
		onChangeText,
		placeholder,
		multiline = false,
		editable = true,
		showLabel = true,
		style,
		...props
	}: InputFieldProps) => {
		const { isDark } = useTheme();

		const activeColors = isDark ? Colors.dark : Colors.light;

		const textColor = activeColors.textPrimaryLight;
		const subTextColor = activeColors.textSecondaryLight;
		const inputBgColor = activeColors.inputBg;

		const showFakePlaceholder = !multiline && !value;

		return (
			<View style={styles.container}>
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
								height: multiline ? 100 : 48,
								textAlignVertical: multiline ? "top" : "center",
								paddingTop: multiline ? 12 : 14,
								paddingBottom: multiline ? 12 : 14,
								minHeight: multiline ? 100 : 48,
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
					/>
				</View>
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
