import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize } from "@coco/shared/config/theme";

/** Mensaje de validación bajo un campo (para campos que no son InputField, como los de inicio de sesión). */
export const FieldError = ({ message }: { message?: string | null }) => {
	const { colors } = useTheme();
	if (!message) return null;
	return (
		<Text style={[styles.text, { color: colors.error }]} accessibilityLiveRegion="polite">
			{message}
		</Text>
	);
};

const styles = StyleSheet.create({
	text: { fontSize: FontSize.sm, marginTop: -6, marginBottom: 8, marginLeft: 4, lineHeight: FontSize.sm + 5 },
});
