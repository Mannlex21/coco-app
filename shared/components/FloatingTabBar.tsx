import React, { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";
import {
	Animated,
	Keyboard,
	Platform,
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
	// En Android la ventana se encoge con el teclado y la barra subiría encima de él: se esconde mientras está abierto.
	const [typing, setTyping] = useState(false);
	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", () => setTyping(true));
		const hide = Keyboard.addListener("keyboardDidHide", () => setTyping(false));
		return () => {
			show.remove();
			hide.remove();
		};
	}, []);
	const { colors } = useTheme();

	const tabs = state.routes.filter((r) => r.name !== roundRoute);
	const current = state.routes[state.index].key;
	const active = tabs.findIndex((r) => r.key === current);

	// Posición de la cápsula y del botón dentro de la fila: la gota viaja entre los dos.
	const [capsule, setCapsule] = useState({ x: 0, width: 0 });
	const [button, setButton] = useState({ x: 0, width: 0 });
	// Ancho de la cápsula menos su borde (1) y relleno (6) de cada lado.
	const tabWidth = Math.max(0, capsule.width - 14) / (tabs.length || 1);
	const target = active < 0 ? button : { x: capsule.x + 7 + tabWidth * active, width: tabWidth };

	// Efecto de gota: el borde que va adelante llega antes que el de atrás, así se estira y se recoge.
	// Con Animated nativo: con Reanimated la gota se quedaba a medio camino al dibujarse la pantalla nueva.
	const left = useRef(new Animated.Value(0)).current;
	const right = useRef(new Animated.Value(0)).current;
	const reducedMotion = useReducedMotion();
	const lastX = useRef<number | null>(null);
	useEffect(() => {
		if (!target.width) return;
		const from = lastX.current;
		lastX.current = target.x;
		// La primera vez, o si el sistema pide reducir movimiento, se coloca sin animar.
		if (from === null || reducedMotion) {
			left.setValue(target.x);
			right.setValue(target.x + target.width);
			return;
		}
		const forward = target.x > from;
		const spring = (value: Animated.Value, toValue: number, leading: boolean) =>
			Animated.spring(value, {
				toValue,
				mass: 1,
				stiffness: leading ? 255 : 150,
				damping: leading ? 26 : 20,
				useNativeDriver: Platform.OS !== "web",
			});
		Animated.parallel([spring(left, target.x, !forward), spring(right, target.x + target.width, forward)]).start();
	}, [target.x, target.width, reducedMotion, left, right]);

	// Cada contenedor dibuja la misma gota y la recorta: sale de uno y entra en el otro. Solo usa transform.
	const drop = (originX: number, restWidth: number) => {
		const rest = restWidth || 1;
		const width = Animated.subtract(right, left);
		return {
			transform: [
				{ translateX: Animated.add(Animated.multiply(Animated.add(left, right), 0.5), -(originX + 1 + restWidth / 2)) },
				{ scaleX: Animated.divide(width, rest) },
				// Al estirarse se aplana un poco, como el agua.
				{ scaleY: width.interpolate({ inputRange: [rest, rest * 1.72], outputRange: [1, 0.82], extrapolate: "clamp" }) },
			],
		};
	};
	// El icono del botón cambia a claro según cuánto lo cubre la gota, para no perderse sobre el fondo.
	const covered = right.interpolate({
		inputRange: [button.x, button.x + (button.width || 1)],
		outputRange: [0, 1],
		extrapolate: "clamp",
	});
	const lightIcon = { opacity: covered };
	const darkIcon = { opacity: Animated.subtract(1, covered) };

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
			style={[styles.wrap, { paddingBottom: bottom }, typing && styles.hidden]}
			pointerEvents={typing ? "none" : "box-none"}
		>
			<View style={styles.row}>
			<View style={[styles.capsule, surface]} onLayout={(e) => setCapsule(e.nativeEvent.layout)}>
				{tabWidth > 0 && (
					<Animated.View pointerEvents="none" style={[styles.pill, { width: tabWidth, backgroundColor: colors.inputBg }, drop(capsule.x, tabWidth)]} />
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
							focused && { borderColor: accent },
						]}
						onLayout={(e) => setButton(e.nativeEvent.layout)}
						accessibilityRole="button"
						accessibilityState={{ selected: focused }}
						accessibilityLabel={
							descriptors[route.key].options.tabBarLabel?.toString() ??
							route.name
						}
					>
						{button.width > 0 && (
							<Animated.View pointerEvents="none" style={[styles.fill, { width: button.width, backgroundColor: accent }, drop(button.x, button.width)]} />
						)}
						<View>
							<Animated.View style={darkIcon}>
								<Ionicons name={roundIcon} size={22} color={colors.textPrimaryLight} />
							</Animated.View>
							<Animated.View style={[StyleSheet.absoluteFill, lightIcon]}>
								<Ionicons name={roundIconActive} size={22} color={colors.textOnPrimary} />
							</Animated.View>
						</View>
						{!!roundBadge && (
							// Insignia circular: invertida cuando el botón está activo (su fondo ya es el color del rol).
							<View style={[styles.roundCount, { backgroundColor: focused ? colors.textOnPrimary : accent, borderWidth: 1, borderColor: accent }]}>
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
	// Sin desmontar: la gota conserva su sitio.
	hidden: { opacity: 0 },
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
		overflow: "hidden",
	},
	pill: { position: "absolute", top: 6, bottom: 6, left: 0, borderRadius: 9999 },
	fill: { position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: 30 },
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
		overflow: "hidden",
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
