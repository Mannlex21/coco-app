import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontWeight } from "@coco/shared/config/theme";
import { useUnreadCount } from "@coco/shared/hooks/useInbox";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Campana con el número de avisos sin leer; abre la bandeja ("Inbox") del navegador principal. */
export const NotificationBell = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const unread = useUnreadCount();
	return (
		<TouchableOpacity
			style={[styles.bell, { backgroundColor: colors.inputBg }]}
			onPress={() => navigation.navigate("Inbox")}
			hitSlop={8}
			accessibilityLabel={unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones"}
		>
			<Ionicons name="notifications-outline" size={22} color={colors.textPrimaryLight} />
			{unread > 0 && (
				<View style={[styles.badge, { backgroundColor: colors.error }]}>
					<Text style={[styles.badgeText, { color: colors.textOnPrimary }]}>{unread > 9 ? "9+" : unread}</Text>
				</View>
			)}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	bell: { width: 44, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	badge: {
		position: "absolute",
		top: -2,
		right: -2,
		minWidth: 18,
		height: 18,
		borderRadius: 9,
		paddingHorizontal: 4,
		alignItems: "center",
		justifyContent: "center",
	},
	badgeText: { fontSize: 11, fontWeight: FontWeight.bold },
});
