import {
	FlatList,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { openFromPush } from "@coco/shared/hooks/usePushNotifications";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { EmptyState } from "@coco/shared/components/EmptyState";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useInbox, type InboxItem } from "@coco/shared/hooks/useInbox";

const ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
	order_confirmed: "checkmark-circle-outline",
	order_assigned: "bicycle-outline",
	order_in_transit: "navigate-outline",
	order_delivered: "checkmark-done-outline",
	order_cancelled_by_business: "close-circle-outline",
	order_expired: "time-outline",
	order_expired_client: "time-outline",
	errand_counteroffer: "pricetag-outline",
	errand_expired: "time-outline",
	no_driver: "alert-circle-outline",
	reschedule_proposed: "calendar-outline",
	deposit_received: "cash-outline",
	refund_pending: "cash-outline",
	refund_done: "cash-outline",
};

const timeAgo = (date: Date) => {
	const mins = Math.floor((Date.now() - date.getTime()) / 60000);
	if (mins < 1) return "Ahora";
	if (mins < 60) return `Hace ${mins} min`;
	const hours = Math.floor(mins / 60);
	if (hours < 24) return `Hace ${hours} h`;
	return date.toLocaleDateString("es-MX", { day: "numeric", month: "short" });
};

export const InboxScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title="Notificaciones" onBack={() => navigation.goBack()} />
			<InboxList />
		</View>
	);
};

/** Los avisos con sus acciones: la pantalla de Notificaciones y, en tablet y computadora, el panel de la campana. */
export const InboxList = ({ onLeave }: { /** Se llama antes de navegar o abrir un diálogo (cierra el panel). */ onLeave?: () => void }) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	// Admin no tiene preferencias de aviso: sus avisos no se pueden silenciar por tipo.
	const canConfigure = useAppStore((s) => (s.appRole ?? s.user?.role) !== "admin");
	const navigation = useNavigation<any>();
	const { showDialog } = useDialog();
	const { items, loaded, markRead, markAllRead, clear } = useInbox();
	const hasUnread = items.some((i) => !i.read);

	const open = (item: InboxItem) => {
		if (!item.read) markRead(item.id);
		// Los avisos sin pedido no llevan a ningún lado: el panel se queda abierto.
		if (typeof item.data?.orderId === "string") onLeave?.();
		openFromPush(navigation, { ...item.data, type: item.type ?? undefined }, {});
	};

	const confirmClear = () => {
		onLeave?.();
		showDialog({
			title: "Borrar notificaciones",
			message: "Se borrarán todos los avisos de tu bandeja.",
			type: "options",
			intent: "error",
			confirmText: "Borrar",
			onConfirm: clear,
		});
	};

	const renderItem = ({ item }: { item: InboxItem }) => (
		<TouchableOpacity
			style={[styles.row, { backgroundColor: item.read ? colors.surfaceLight : colors.inputBg, borderColor: colors.borderLight }]}
			onPress={() => open(item)}
			activeOpacity={0.8}
		>
			<View style={[styles.icon, { backgroundColor: colors.surfaceLight }]}>
				<Ionicons name={ICONS[item.type ?? ""] ?? "notifications-outline"} size={22} color={accent} />
			</View>
			<View style={{ flex: 1, gap: 2 }}>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: item.read ? FontWeight.semibold : FontWeight.bold }}>{item.title}</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{item.body}</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>{timeAgo(item.createdAt)}</Text>
			</View>
			{!item.read && <View style={[styles.dot, { backgroundColor: accent }]} />}
		</TouchableOpacity>
	);

	return (
		<>
			<View style={styles.toolbar}>
				<TouchableOpacity onPress={markAllRead} disabled={!hasUnread} hitSlop={8}>
					<Text style={{ color: hasUnread ? accent : colors.textSecondaryLight, fontWeight: FontWeight.semibold }}>Marcar como leídas</Text>
				</TouchableOpacity>
				<View style={styles.toolbarRight}>
					{items.length > 0 && (
						<TouchableOpacity onPress={confirmClear} hitSlop={8} accessibilityLabel="Borrar todas">
							<Ionicons name="trash-outline" size={22} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					)}
					{canConfigure && (
						<TouchableOpacity onPress={() => {
							onLeave?.();
							navigation.navigate("NotificationPrefs");
						}} hitSlop={8} accessibilityLabel="Preferencias">
							<Ionicons name="settings-outline" size={22} color={colors.textPrimaryLight} />
						</TouchableOpacity>
					)}
				</View>
			</View>
			<FlatList
				data={items}
				keyExtractor={(i) => i.id}
				renderItem={renderItem}
				contentContainerStyle={styles.list}
				ListEmptyComponent={
					loaded ? (
						<EmptyState isFiltering={false} colors={colors} title="Sin notificaciones" description="Aquí verás los avisos de tus pedidos, citas y mandados." />
					) : undefined
				}
			/>
		</>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	toolbar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: Spacing.lg, paddingTop: Spacing.md },
	toolbarRight: { flexDirection: "row", gap: Spacing.lg },
	list: { padding: Spacing.lg, gap: Spacing.sm, flexGrow: 1 },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.md, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg },
	icon: { width: 40, height: 40, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	dot: { width: 10, height: 10, borderRadius: 5 },
});
