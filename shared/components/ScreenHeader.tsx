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
	onBack: () => void;
	fontSizeTitle?: number;
	rightActions?: ReactNode;
}

export const ScreenHeader = memo(
	({
		title,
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
	headerTitle: {
		fontWeight: "800",
		flex: 1,
	},
	rightActionsContainer: {
		flexDirection: "row",
		alignItems: "center",
		padding: 15,
	},
});

ScreenHeader.displayName = "ScreenHeader";
