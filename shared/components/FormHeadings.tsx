import React from "react";
import { StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

type HeadingProps = {
	title: string;
	/** Texto de apoyo debajo del título, en textSecondaryLight. */
	subtitle?: string;
	children?: React.ReactNode;
	style?: StyleProp<ViewStyle>;
};

/**
 * Jerarquía única de títulos/subtítulos de formularios (las 4 apps).
 * Nivel 1 — `FormSection`: título de sección (oscuro, grande y en negritas).
 */
export const FormSection = ({ title, subtitle, children, style }: HeadingProps) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.stack, style]}>
			<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg, fontWeight: FontWeight.bold }}>{title}</Text>
			{!!subtitle && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{subtitle}</Text>}
			{children}
		</View>
	);
};

/** Nivel 2 — `FormSubsection`: subsección anidada dentro de una sección. */
export const FormSubsection = ({ title, subtitle, children, style }: HeadingProps) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.stack, style]}>
			<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.semibold }}>{title}</Text>
			{!!subtitle && <Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{subtitle}</Text>}
			{children}
		</View>
	);
};

/** Nivel 3 — `FormGroupLabel`: etiqueta pequeña en mayúsculas para un grupo de campos. */
export const FormGroupLabel = ({ children, style }: { children?: React.ReactNode; style?: StyleProp<TextStyle> }) => {
	const { colors } = useTheme();
	return (
		<Text
			style={[
				{
					color: colors.textSecondaryLight,
					fontSize: FontSize.xs,
					fontWeight: FontWeight.semibold,
					letterSpacing: 0.5,
					textTransform: "uppercase",
				},
				style,
			]}
		>
			{children}
		</Text>
	);
};

/** Etiqueta de un campo que no es `InputField` (p. ej. una imagen): se ve igual que las suyas. */
export const FieldLabel = ({ children }: { children: React.ReactNode }) => {
	const { colors } = useTheme();
	return <Text style={[styles.field, { color: colors.textSecondaryLight }]}>{children}</Text>;
};

const styles = StyleSheet.create({
	stack: { gap: Spacing.sm },
	field: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginTop: 10, marginBottom: 6 },
});
