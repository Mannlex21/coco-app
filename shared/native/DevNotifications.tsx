// Contraparte de las push en Expo Go: el aviso de §7.5, pero desde arriba con el color de notificación.
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, StyleSheet, Vibration } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NoticeBar, NOTICE_HEIGHT } from "@coco/shared/components/NoticeBar";
import { Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { IS_EXPO_GO } from "./expoGo";
import { emitDevNotification, listenSystemNotifications, onDevNotification, openDevNotification, type DevNotification } from "./notifications";

const SHOW_MS = 4000;

/** En Expo Go y en web no llegan push: cada aviso nuevo de la bandeja (lo mismo que se manda por push) se muestra arriba. */
export const useDevNotificationFeed = (userId: string | undefined) => {
	const supabase = useSupabaseContext();
	useEffect(() => {
		if (!(IS_EXPO_GO || Platform.OS === "web") || !userId) return;
		const stopSystem = listenSystemNotifications();
		const channel = supabase
			.channel(`dev-push:${userId}:${Math.random().toString(36).slice(2)}`)
			.on("postgres_changes", { event: "INSERT", schema: "public", table: "user_notifications", filter: `user_id=eq.${userId}` }, (payload) => {
				const row = payload.new as { id: string; title: string; body: string; data?: Record<string, unknown>; app?: string | null };
				const app = useAppStore.getState().appRole;
				if (row.app && app && row.app !== app) return;
				emitDevNotification({ id: row.id, title: row.title, body: row.body, data: row.data ?? {} });
			})
			.subscribe();
		return () => {
			stopSystem();
			void supabase.removeChannel(channel);
		};
	}, [supabase, userId]);
};

/** Va una vez en la raíz; fuera de Expo Go y web no recibe nada. */
export const DevNotificationHost = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const [current, setCurrent] = useState<DevNotification | null>(null);
	const progress = useRef(new Animated.Value(0)).current;

	useEffect(() => {
		const sub = onDevNotification((n) => {
			Vibration.vibrate(200);
			setCurrent(n);
		});
		return sub.remove;
	}, []);

	useEffect(() => {
		if (!current) return;
		progress.setValue(0);
		Animated.timing(progress, { toValue: 1, duration: 200, useNativeDriver: true }).start();
		const timer = setTimeout(() => setCurrent(null), SHOW_MS);
		return () => clearTimeout(timer);
	}, [current, progress]);

	if (!current) return null;
	return (
		<Animated.View
			pointerEvents="box-none"
			style={[
				styles.top,
				{
					top: insets.top + Spacing.sm,
					opacity: progress,
					transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [-NOTICE_HEIGHT, 0] }) }],
				},
			]}
		>
			<NoticeBar
				icon="notifications"
				accent={colors.notification}
				text={`${current.title}: ${current.body}`}
				onPress={() => {
					openDevNotification(current);
					setCurrent(null);
				}}
			/>
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	top: { position: "absolute", left: 0, right: 0, paddingHorizontal: Spacing.md },
});
