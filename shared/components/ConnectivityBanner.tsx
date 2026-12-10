import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import NetInfo from "@react-native-community/netinfo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";

/**
 * Franja que avisa cuando no hay internet; al volver, cada app recarga sola.
 * No se exporta desde `components/index`: usa el módulo nativo de NetInfo y solo lo
 * enlazan las apps que lo tienen en su package.json (driver y client).
 */
export const ConnectivityBanner = ({ message }: { message: string }) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const [offline, setOffline] = useState(false);

	useEffect(
		() =>
			NetInfo.addEventListener((state) =>
				setOffline(state.isConnected === false),
			),
		[],
	);

	if (!offline) return null;
	return (
		<Text
			accessibilityRole="alert"
			style={[
				styles.banner,
				{
					backgroundColor: colors.error,
					color: colors.textOnPrimary,
					paddingTop: insets.top + 4,
				},
			]}
		>
			{message}
		</Text>
	);
};

const styles = StyleSheet.create({
	banner: {
		textAlign: "center",
		fontSize: FontSize.sm,
		fontWeight: FontWeight.semibold,
		paddingBottom: 6,
		paddingHorizontal: Spacing.md,
	},
});
