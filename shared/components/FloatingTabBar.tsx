import React, { useRef, useState } from "react";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import {
	Pressable,
	StyleSheet,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../hooks/useTheme";
import { useIsTablet } from "../hooks/useIsTablet";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** Alto de la barra sin el inset inferior (8 de relleno + 60 de cápsula). Lo usan los botones flotantes para ir encima. */
export const TAB_BAR_CONTENT_HEIGHT = 68;

/** Separación extra bajo la barra en tablets, donde pegada al borde se siente apretada. */
const TABLET_EXTRA_BOTTOM = 16;

/** Distancia de la barra flotante al borde inferior: barra del sistema (mín. 8) y, en tablet, un poco más. */
export const useTabBarBottom = () => {
	const insets = useSafeAreaInsets();
	const isTablet = useIsTablet();
	return Math.max(insets.bottom, 8) + (isTablet ? TABLET_EXTRA_BOTTOM : 0);
};

interface Props extends BottomTabBarProps {
	/** Color del rol (clientBg / businessBg / driverBg). */
	accent: string;
	/** Ruta que se muestra como botón redondo aparte (Pedidos / Agenda). */
	roundRoute: string;
	roundIcon: IconName;
	roundIconActive: IconName;
	roundBadge?: number;
	/** Insignias de las pestañas de la cápsula, por nombre de ruta. */
	badges?: Record<string, number | undefined>;
	icons: Record<string, [IconName, IconName]>;
}

/**
 * Barra inferior flotante (Sol 5): cápsula con borde fino y sombra casi nula,
 * más un botón redondo para la acción principal. Es lo único redondo de la app.
 */
export const FloatingTabBar = ({
	state,
	descriptors,
	navigation,
	accent,
	roundRoute,
	roundIcon,
	roundIconActive,
	roundBadge,
	badges,
	icons,
}: Props) => {
	const bottom = useTabBarBottom();
	const { colors } = useTheme();

	const tabs = state.routes.filter((r) => r.name !== roundRoute);
	const active = tabs.findIndex((r) => r.key === state.routes[state.index].key);
	// En el botón redondo la píldora se oculta y recuerda dónde estaba, para no entrar desde fuera al volver.
	const lastActive = useRef(0);
	if (active >= 0) lastActive.current = active;
	const [capsuleWidth, setCapsuleWidth] = useState(0);
	// Ancho de la cápsula menos su borde (1) y relleno (6) de cada lado.
	const tabWidth = Math.max(0, capsuleWidth - 14) / (tabs.length || 1);
	const offset = tabWidth * lastActive.current;
	// withTiming respeta solo el ajuste del sistema de reducir movimiento.
	const glide = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(offset, { duration: 220 }) }] }), [offset]);

	const go = (routeName: string, key: string, focused: boolean) => {
		const event = navigation.emit({
			type: "tabPress",
			target: key,
			canPreventDefault: true,
		});
		if (!focused && !event.defaultPrevented) navigation.navigate(routeName);
	};

	// Flotante y plano: sin sombra, se separa del fondo por borde y color propio.
	const surface = {
		backgroundColor: colors.floatingBg,
		borderColor: colors.borderStrong,
	};

	return (
		<View
			style={[styles.wrap, { paddingBottom: bottom }]}
			pointerEvents="box-none"
		>
			<View style={styles.row}>
			<View style={[styles.capsule, surface]} onLayout={(e) => setCapsuleWidth(e.nativeEvent.layout.width)}>
				{tabWidth > 0 && (
					<Animated.View
						pointerEvents="none"
						style={[styles.pill, { width: tabWidth, backgroundColor: colors.inputBg, opacity: active < 0 ? 0 : 1 }, glide]}
					/>
				)}
				{tabs.map((route) => {
						const focused = state.routes[state.index].key === route.key;
						const { options } = descriptors[route.key];
						const label =
							typeof options.tabBarLabel === "string"
								? options.tabBarLabel
								: (options.title ?? route.name);
						const [off, on] = icons[route.name] ?? [
							"help-outline",
							"help",
						];
						return (
							<Pressable
								key={route.key}
								onPress={() => go(route.name, route.key, focused)}
								style={styles.tab}
								accessibilityRole="button"
								accessibilityState={{ selected: focused }}
								accessibilityLabel={label}
							>
								<View>
									<Ionicons
										name={focused ? on : off}
										size={20}
										color={focused ? colors.textPrimaryLight : colors.textSecondaryLight}
									/>
									{!!badges?.[route.name] && (
										<View
											style={[
												styles.tabDot,
												{
													backgroundColor: accent,
													borderColor: colors.floatingBg,
												},
											]}
										/>
									)}
								</View>
								<Text
									style={[
										styles.label,
										{
											color: focused
												? colors.textPrimaryLight
												: colors.textSecondaryLight,
											fontWeight: focused ? "700" : "500",
										},
									]}
									numberOfLines={1}
								>
									{label}
								</Text>
							</Pressable>
						);
					})}
			</View>

			{(() => {
				const route = state.routes.find((r) => r.name === roundRoute);
				if (!route) return null;
				const focused = state.routes[state.index].key === route.key;
				return (
					<Pressable
						onPress={() => go(route.name, route.key, focused)}
						style={[
							styles.round,
							!!roundBadge && styles.roundWide,
							surface,
							focused && { backgroundColor: accent, borderColor: accent },
						]}
						accessibilityRole="button"
						accessibilityState={{ selected: focused }}
						accessibilityLabel={
							descriptors[route.key].options.tabBarLabel?.toString() ??
							route.name
						}
					>
						<Ionicons
							name={focused ? roundIconActive : roundIcon}
							size={22}
							color={focused ? colors.textOnPrimary : colors.textPrimaryLight}
						/>
						{!!roundBadge && (
							// Insignia circular: invertida cuando el botón está activo (su fondo ya es el color del rol).
							<View style={[styles.roundCount, { backgroundColor: focused ? colors.textOnPrimary : accent }]}>
								<Text style={[styles.roundCountText, { color: focused ? accent : colors.textOnPrimary }]}>
									{roundBadge > 9 ? "+9" : roundBadge}
								</Text>
							</View>
						)}
					</Pressable>
				);
			})()}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	// Superpuesta y sin fondo: el contenido con scroll pasa por debajo; solo la cápsula y el botón son opacos.
	wrap: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		alignItems: "center",
	},
	// En tablet la barra no se estira de lado a lado: se queda del ancho de un teléfono grande, centrada.
	row: {
		width: "100%",
		maxWidth: 640,
		flexDirection: "row",
		alignItems: "center",
		gap: 10,
		paddingHorizontal: 16,
		paddingTop: 8,
	},
	capsule: {
		flex: 1,
		flexDirection: "row",
		height: 60,
		padding: 6,
		borderRadius: 9999,
		borderWidth: 1,
	},
	pill: { position: "absolute", top: 6, bottom: 6, left: 6, borderRadius: 9999 },
	tab: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 9999,
		gap: 2,
	},
	label: { fontSize: 10 },
	round: {
		minWidth: 60,
		height: 60,
		borderRadius: 30,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	// Con pendientes el botón se ensancha: el número va a un costado del icono y la cápsula cede ese ancho.
	roundWide: { flexDirection: "row-reverse", gap: 6, paddingHorizontal: 16 },
	roundCount: { minWidth: 26, height: 26, paddingHorizontal: 6, borderRadius: 13, alignItems: "center", justifyContent: "center" },
	roundCountText: { fontSize: 12, fontWeight: "800" },
	tabDot: {
		position: "absolute",
		top: -2,
		right: -4,
		width: 10,
		height: 10,
		borderRadius: 5,
		borderWidth: 2,
	},
});
