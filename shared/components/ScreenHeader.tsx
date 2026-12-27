import {
	View,
	TouchableOpacity,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize } from "@coco/shared/config/theme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { createContext, memo, ReactNode, useContext } from "react";

/** `true` dentro de pestañas: el título ya lo pone quien las dibuja (los pasos, `step`, sí se ven). */
export const InTabs = createContext(false);

/** `true` donde el menú lateral ya permite ir a otra sección: la flecha de regreso sobra. */
export const HideBack = createContext(false);

interface SectionHeaderProps {
	title: string;
	/** Texto de apoyo bajo el título. */
	subtitle?: string;
	/** Sin `onBack` no hay flecha (contenido que ya está junto a su menú). */
	onBack?: () => void;
	/** La flecha vuelve un paso dentro de la misma pantalla: se muestra siempre. */
	step?: boolean;
	fontSizeTitle?: number;
	rightActions?: ReactNode;
}

export const ScreenHeader = memo(
	({
		title,
		subtitle,
		onBack,
		step,
		fontSizeTitle = FontSize.title,
		rightActions,
	}: SectionHeaderProps) => {
		const { colors } = useTheme();
		const textColor = colors.textPrimaryLight;
		const isTablet = useIsTablet();
		const hidden = useContext(HideBack);
		const inTabs = useContext(InTabs);
		if (inTabs && !step) return null;

		return (
			<View style={[styles.headerWrapper, isTablet && styles.headerWrapperTablet]}>
				<View style={styles.headerContent}>
					{onBack && (step || !hidden) && (
						<TouchableOpacity
							onPress={onBack}
							style={styles.backButton}
							activeOpacity={0.7}
							accessibilityRole="button"
							accessibilityLabel="Regresar"
						>
							<Ionicons
								name="arrow-back"
								size={isTablet ? 30 : 24}
								color={textColor}
							/>
						</TouchableOpacity>
					)}

					<View style={styles.titleBlock}>
						<Text
							style={[
								styles.headerTitle,
								{
									color: textColor,
									fontSize: fontSizeTitle,
								},
							]}
							numberOfLines={1}
							ellipsizeMode="tail"
						>
							{title}
						</Text>
						{!!subtitle && (
							<Text style={[styles.headerSubtitle, { color: colors.textSecondaryLight }]}>{subtitle}</Text>
						)}
					</View>

					{/* Contenedor para acciones en el extremo derecho */}
					{rightActions && (
						<View style={styles.rightActionsContainer}>
							{rightActions}
						</View>
					)}
				</View>
			</View>
		);
	},
);

const styles = StyleSheet.create({
	headerWrapper: {
		paddingHorizontal: 16,
		paddingTop: 16,
		paddingBottom: 8,
	},
	// Tablet: el encabezado respira más.
	headerWrapperTablet: {
		paddingHorizontal: 28,
		paddingTop: 28,
		paddingBottom: 14,
	},
	headerContent: {
		flexDirection: "row",
		alignItems: "center",
	},
	backButton: {
		paddingVertical: 8,
		paddingRight: 16, // Devolvemos su espacio original
	},
	titleBlock: { flex: 1 },
	headerTitle: {
		fontWeight: "800",
	},
	headerSubtitle: { fontSize: FontSize.md, marginTop: 2 },
	rightActionsContainer: {
		flexDirection: "row",
		alignItems: "center",
		padding: 15,
	},
});

ScreenHeader.displayName = "ScreenHeader";
