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
import { memo, ReactNode } from "react";

interface SectionHeaderProps {
	title: string;
	/** Texto de apoyo bajo el título. */
	subtitle?: string;
	/** Sin `onBack` no hay flecha (contenido que ya está junto a su menú). */
	onBack?: () => void;
	fontSizeTitle?: number;
	rightActions?: ReactNode;
}

export const ScreenHeader = memo(
	({
		title,
		subtitle,
		onBack,
		fontSizeTitle = FontSize.title,
		rightActions,
	}: SectionHeaderProps) => {
		const { colors } = useTheme();
		const textColor = colors.textPrimaryLight;
		const isTablet = useIsTablet();

		return (
			<View style={[styles.headerWrapper, isTablet && styles.headerWrapperTablet]}>
				<View style={styles.headerContent}>
					{onBack && (
						<TouchableOpacity
							onPress={onBack}
							style={styles.backButton}
							activeOpacity={0.7}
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
