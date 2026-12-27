import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Animated, Keyboard, PanResponder, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useFocusEffect } from "@react-navigation/native";
import { BorderRadius, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useImmersive } from "@coco/shared/hooks/useImmersive";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { SHEET_RADIUS, StorefrontRoundButton } from "@coco/shared/storefront/StorefrontHeader";

const HANDLE_HEIGHT = 24;
/** Partes de la pantalla: lo más que ocupa el panel recogido y lo que ocupa extendido. */
const MAX_COLLAPSED = 0.7;
const EXPANDED = 0.9;
/** Cuánto baja el degradado por debajo de la barra de estado. */
const FADE_TAIL = 40;
/** Ancho del panel en pantalla ancha: va a un lado del mapa y no se desliza. */
const SIDE_WIDTH = 380;

interface Props {
	onBack: () => void;
	/** El mapa de fondo; recibe cuánto le tapan el panel (abajo o a la derecha) y la barra de estado. */
	renderMap: (bottomInset: number, topInset: number, rightInset: number) => ReactNode;
	/** Lo único que se ve con el panel recogido: lo que toca ahora y su botón. */
	peek: ReactNode;
	/** Se descubre al subir el panel. */
	children: ReactNode;
	/** Botones fijos al pie del panel, esté recogido o extendido. */
	footer?: ReactNode;
}

/** Mapa a toda la pantalla (también bajo la barra de estado, con un degradado), con el botón de regresar encima, y un panel que se desliza hacia arriba para ver el resto. */
export const MapSheet = ({ onBack, renderMap, peek, children, footer }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const wide = useIsWide();
	const immersive = useImmersive((s) => s.on);
	const top = immersive ? insets.top : 0;
	const [height, setHeight] = useState(0);
	const [peekHeight, setPeekHeight] = useState(0);
	const [footerHeight, setFooterHeight] = useState(0);
	const [expanded, setExpanded] = useState(false);
	const [panel] = useState(() => new Animated.Value(0));
	const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
	const below = footer ? footerHeight + Spacing.sm : insets.bottom + Spacing.md;
	const collapsed = peekHeight ? Math.min(HANDLE_HEIGHT + peekHeight + below, height * MAX_COLLAPSED) : 0;

	// Al terminar la transición, para que la pantalla anterior no brinque mientras aún se ve.
	useFocusEffect(
		useCallback(() => {
			const timer = setTimeout(() => useImmersive.setState({ on: true }), 350);
			return () => {
				clearTimeout(timer);
				useImmersive.setState({ on: false });
			};
		}, []),
	);
	useEffect(() => {
		if (!height || !collapsed) return;
		Animated.timing(panel, { toValue: expanded ? Math.min(height * EXPANDED, height - top - 36 - Spacing.md * 2) : collapsed, duration: 220, useNativeDriver: false }).start();
		if (!expanded) scroll.current?.scrollTo({ y: 0, animated: false });
	}, [height, collapsed, expanded, panel, top]);
	// Al escribir en el panel sube para que el campo quede a la vista.
	useEffect(() => {
		const show = Keyboard.addListener("keyboardDidShow", () => setExpanded(true));
		return () => show.remove();
	}, []);
	// Solo se queda el gesto si hay arrastre: un toque sigue llegando a los botones.
	const [drag] = useState(() =>
		PanResponder.create({
			onMoveShouldSetPanResponder: (_e, { dx, dy }) => Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx),
			onPanResponderRelease: (_e, { dy }) => setExpanded(dy < 0),
		}),
	);

	const back = (
		<View style={[styles.back, { top: top + (immersive ? Spacing.sm : Spacing.md) }]}>
			<StorefrontRoundButton icon="arrow-back" label="Regresar" onPress={onBack} />
		</View>
	);

	if (wide) {
		return (
			<View style={styles.flex}>
				{renderMap(0, top, SIDE_WIDTH + Spacing.md)}
				{back}
				<View
					style={[styles.side, { top: top + Spacing.md, maxHeight: "94%", backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
				>
					<ScrollView contentContainerStyle={styles.sideContent} keyboardShouldPersistTaps="handled">
						{peek}
						<View style={styles.rest}>{children}</View>
					</ScrollView>
					{!!footer && <View style={[styles.sideFooter, { borderColor: colors.borderLight }]}>{footer}</View>}
				</View>
			</View>
		);
	}

	return (
		<View style={styles.flex} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
			{height > 0 && renderMap(collapsed, top, 0)}
			{top > 0 && (
				// Funde la barra de estado con el mapa: sus íconos se siguen leyendo.
				<Svg pointerEvents="none" style={styles.fade} width="100%" height={top + FADE_TAIL}>
					<Defs>
						<LinearGradient id="statusFade" x1="0" y1="0" x2="0" y2="1">
							<Stop offset="0" stopColor={colors.surfaceLight} stopOpacity={0.95} />
							<Stop offset="0.55" stopColor={colors.surfaceLight} stopOpacity={0.75} />
							<Stop offset="1" stopColor={colors.surfaceLight} stopOpacity={0} />
						</LinearGradient>
					</Defs>
					<Rect width="100%" height="100%" fill="url(#statusFade)" />
				</Svg>
			)}
			{back}
			<Animated.View style={[styles.panel, { height: panel, backgroundColor: colors.surfaceLight }]}>
				<View {...drag.panHandlers}>
					<TouchableOpacity
						style={styles.handle}
						activeOpacity={0.8}
						onPress={() => setExpanded((v) => !v)}
						accessibilityRole="button"
						accessibilityLabel={expanded ? "Ver más mapa" : "Ver más detalles"}
					>
						<View style={[styles.grip, { backgroundColor: colors.borderStrong }]} />
					</TouchableOpacity>
				</View>
				<ScrollView
					ref={scroll}
					scrollEnabled={expanded}
					contentContainerStyle={[styles.content, { paddingBottom: (footer ? 0 : insets.bottom) + Spacing.lg }]}
					keyboardShouldPersistTaps="handled"
				>
					{/* Extendido, el arrastre aquí es el desplazamiento normal. */}
					<View {...(expanded ? {} : drag.panHandlers)} onLayout={(e) => setPeekHeight(e.nativeEvent.layout.height)}>
						{peek}
					</View>
					{/* Oculto mientras está recogido, para que no asome bajo el botón. */}
					<View style={[styles.rest, !expanded && styles.hidden]}>{children}</View>
				</ScrollView>
				{!!footer && (
					<View
						onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
						style={[
							styles.footer,
							{ paddingBottom: insets.bottom + Spacing.sm, borderColor: colors.borderLight, borderTopWidth: expanded ? StyleSheet.hairlineWidth : 0 },
						]}
					>
						{footer}
					</View>
				)}
			</Animated.View>
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	fade: { position: "absolute", top: 0, left: 0, right: 0 },
	back: { position: "absolute", left: Spacing.md },
	panel: {
		position: "absolute",
		left: 0,
		right: 0,
		bottom: 0,
		borderTopLeftRadius: SHEET_RADIUS,
		borderTopRightRadius: SHEET_RADIUS,
		overflow: "hidden",
	},
	handle: { height: HANDLE_HEIGHT, alignItems: "center", justifyContent: "center" },
	grip: { width: 40, height: 4, borderRadius: 2 },
	content: { paddingHorizontal: Spacing.md, gap: Spacing.lg },
	rest: { gap: Spacing.md },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
	hidden: { opacity: 0 },
	side: { position: "absolute", right: Spacing.md, width: SIDE_WIDTH, borderWidth: 1, borderRadius: BorderRadius.lg, overflow: "hidden" },
	sideContent: { padding: Spacing.md, gap: Spacing.lg },
	sideFooter: { padding: Spacing.md, borderTopWidth: StyleSheet.hairlineWidth },
});
