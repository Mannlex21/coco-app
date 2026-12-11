import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { APP_VERSION_LABEL } from "@coco/shared/config/version";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Única referencia de versión en el perfil: «Versión x (build n)». */
export const VersionText = () => {
	const { colors } = useTheme();
	return <Text style={[styles.text, { color: colors.textSecondaryLight }]}>{APP_VERSION_LABEL}</Text>;
};

const styles = StyleSheet.create({
	text: { textAlign: "center", fontSize: FontSize.xs, fontWeight: FontWeight.medium, paddingTop: Spacing.md },
});
