import { useNavigation } from "@react-navigation/native";
import { HeaderMenu } from "@coco/shared/components/HeaderMenu";
import { useUnreadCount } from "@coco/shared/hooks/useInbox";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { InboxList } from "@coco/shared/screens/InboxScreen";

/**
 * Campana con el número de avisos sin leer. En teléfono abre la bandeja ("Inbox") del navegador principal; en tablet y
 * computadora despliega los avisos en un panel bajo ella.
 */
export const NotificationBell = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const unread = useUnreadCount();
	const tablet = useIsTablet();
	return (
		<HeaderMenu
			icon="notifications-outline"
			title="Notificaciones"
			label={unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones"}
			badge={unread}
			badgeMax={9}
			badgeColor={colors.error}
			onPress={tablet ? undefined : () => navigation.navigate("Inbox")}
		>
			{(close) => <InboxList onLeave={close} />}
		</HeaderMenu>
	);
};
