import { useContext } from "react";
import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { BottomTabBarHeightContext } from "@react-navigation/bottom-tabs";
import { TAB_BAR_CONTENT_HEIGHT, useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import {
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { FloatingSaveButton } from "@coco/shared/components/FloatingSaveButton";

type IoniconsProps = React.ComponentProps<typeof Ionicons>;
type IoniconsName = IoniconsProps["name"];

interface FloatingButtonProps {
	label: string;
	iconName?: IoniconsName;
	onPress: () => void;
	disabled?: boolean;
	/** En tablet y web va en la barra inferior con divisor, como «Agregar zonas». */
	bar?: boolean;
}

export const FloatingButton = ({
	label,
	iconName = "add",
	onPress,
	disabled = false,
	bar,
}: FloatingButtonProps) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const tabBarBottom = useTabBarBottom();
	const tablet = useIsTablet();
	// Dentro de las pestañas la barra flotante tapa el fondo de la pantalla: el botón va encima de ella.
	const inTabs = useContext(BottomTabBarHeightContext) !== undefined;
	const bottom = inTabs
		? TAB_BAR_CONTENT_HEIGHT + tabBarBottom + Spacing.sm
		: tabBarBottom + Spacing.sm; // fuera de pestañas: sobre la barra del sistema (más alta en tablet)

	if (bar && tablet) return <FloatingSaveButton title={label} onPress={onPress} disabled={disabled} />;

	return (
		<View style={[styles.fabFixedWrapper, { bottom }]} pointerEvents="box-none">
			<TouchableOpacity
				style={[
					styles.fabUber,
					{
						backgroundColor: accent,
						opacity: disabled ? 0.7 : 1,
					},
				]}
				onPress={onPress}
				disabled={disabled}
			>
				{iconName && (
					<Ionicons
						name={iconName}
						size={20}
						color={colors.textOnPrimary}
						style={styles.fabIcon}
					/>
				)}
				<Text style={[styles.fabText, { color: colors.textOnPrimary }]}>
					{label}
				</Text>
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	fabFixedWrapper: {
		position: "absolute",
		bottom: Spacing.lg,
		left: 0,
		right: 0,
		alignItems: "center",
		justifyContent: "center",
		pointerEvents: "box-none",
	},
	fabUber: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		height: 46,
		paddingHorizontal: Spacing.lg,
		borderRadius: 8,
		minWidth: 150,
	},
	fabIcon: {
		marginRight: 4,
	},
	fabText: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.semibold,
	},
});
