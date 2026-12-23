import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize } from "@coco/shared/config/theme";

/**
 * Mensaje de validación bajo un campo (§7.5). Su renglón queda reservado aunque no haya error.
 * Por defecto se sube hacia un campo con margen inferior (inicio de sesión); `flush` para el resto.
 */
export const FieldError = ({ message, flush, muted }: { message?: string | null; flush?: boolean; /** Texto de ayuda, no error. */ muted?: boolean }) => {
	const { colors } = useTheme();
	return (
		<Text style={[styles.text, flush ? styles.flush : styles.pulled, { color: muted ? colors.textSecondaryLight : colors.error }]} accessibilityLiveRegion="polite">
			{message || " "}
		</Text>
	);
};

const styles = StyleSheet.create({
	text: { fontSize: FontSize.sm, marginLeft: 4, lineHeight: FontSize.sm + 5, minHeight: FontSize.sm + 5 },
	pulled: { marginTop: -6, marginBottom: 8 },
	flush: { marginTop: 4 },
});
