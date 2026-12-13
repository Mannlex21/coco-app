import React, { useEffect } from "react";
import {
	StatusBar,
	StyleSheet,
	View,
	useWindowDimensions,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import Svg, { Path } from "react-native-svg";
import Animated, {
	Easing,
	interpolateColor,
	useAnimatedProps,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useTheme } from "../hooks/useTheme";
import glyphs from "../config/cocoGlyphs.json";

const AnimatedPath = Animated.createAnimatedComponent(Path);

// Geometría en un lienzo de 300 x 120 (ver splash aprobado en Sol 5).
const VB = { w: 300, h: 120 };
const STROKE = 13;
const RING_CENTER = { x: 237, y: 60 };
const LEAF_BASE = { x: 249.7, y: 36.1 };
const LEN_C = 115.2; // arco de 300° con r = 22
const LEN_O = 138.2; // círculo completo con r = 22
const D_C1 = "M 82.05 49 A 22 22 0 1 0 82.05 71";
const D_O = "M 121 38 A 22 22 0 1 1 121 82 A 22 22 0 1 1 121 38";
const D_C2 = "M 198.05 49 A 22 22 0 1 0 198.05 71";
const D_RING = "M 237 38 A 22 22 0 1 1 237 82 A 22 22 0 1 1 237 38";
// Símbolo propio de cada app dentro del anillo (caja de 100 x 100; ver shared/config/cocoGlyphs.json).
const GLYPH_SIZE = 17;
const D_LEAF = "M0 0 C -7.2 -6 -6.7 -17.3 0 -24 C 6.7 -17.3 7.2 -6 0 0 Z";

const DRAW_EASE = Easing.bezier(0.5, 0, 0.2, 1);
const EXIT_EASE = Easing.bezier(0.6, 0, 0.2, 1);

// Tiempos (ms)
const T = {
	c1: 200,
	o: 650,
	c2: 1100,
	ring: 1550,
	leaf: 2200,
	tag: 2900,
	exit: 3700,
	end: 4700,
};

export type CocoGlyphKey = keyof typeof glyphs;

interface Props {
	/** Color del rol: última letra, etiqueta y fondo de salida. */
	color: string;
	/** Símbolo de la app dentro del anillo. */
	glyph: CocoGlyphKey;
	/** Nombre del rol que se muestra bajo el logo (ej. "Negocios"). */
	label: string;
	/** Se llama cuando termina la animación. */
	onFinish?: () => void;
}

/** Progreso 0 → 1 con retraso, para encadenar fases del splash. */
const usePhase = (delay: number, duration: number, skip: boolean) => {
	const v = useSharedValue(skip ? 1 : 0);
	useEffect(() => {
		if (!skip) {
			v.value = withDelay(
				delay,
				withTiming(1, { duration, easing: DRAW_EASE }),
			);
		}
	}, [delay, duration, skip, v]);
	return v;
};

export const CocoSplash: React.FC<Props> = ({ color, label, glyph, onFinish }) => {
	const { colors, isDark } = useTheme();
	const { width: winW } = useWindowDimensions();
	const reduced = useReducedMotion();

	const bg = colors.backgroundLight;
	const ink = colors.textPrimaryLight;
	const W = Math.min(winW * 0.78, 360);
	const H = (W * VB.h) / VB.w;
	const k = W / VB.w;

	const c1 = usePhase(T.c1, 550, reduced);
	const o = usePhase(T.o, 550, reduced);
	const c2 = usePhase(T.c2, 550, reduced);
	const ring = usePhase(T.ring, 600, reduced);
	const tag = usePhase(T.tag, 500, reduced);

	const leaf = useSharedValue(reduced ? 1 : 0);
	const exit = useSharedValue(0);
	const out = useSharedValue(1);

	useEffect(() => {
		if (reduced) {
			const id = setTimeout(() => onFinish?.(), 800);
			return () => clearTimeout(id);
		}
		leaf.value = withDelay(
			T.leaf,
			withSpring(1, { damping: 7, stiffness: 120, mass: 0.8 }),
		);
		exit.value = withDelay(
			T.exit,
			withTiming(1, { duration: 750, easing: EXIT_EASE }),
		);
		out.value = withDelay(T.end - 250, withTiming(0, { duration: 250 }));
		const id = setTimeout(() => onFinish?.(), T.end);
		return () => clearTimeout(id);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const useDash = (p: typeof c1, len: number) =>
		useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }));
	const c1Props = useDash(c1, LEN_C);
	const oProps = useDash(o, LEN_O);
	const c2Props = useDash(c2, LEN_C);
	const ringProps = useAnimatedProps(() => ({
		strokeDashoffset: LEN_O * (1 - ring.value),
		stroke: interpolateColor(exit.value, [0, 1], [color, colors.textOnPrimary]),
	}));

	const glyphProps = useAnimatedProps(() => ({
		fill: interpolateColor(exit.value, [0, 1], [color, colors.textOnPrimary]),
		opacity: Math.min(leaf.value, 1),
	}));

	const screenStyle = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(exit.value, [0, 1], [bg, color]),
		opacity: out.value,
	}));
	const lettersStyle = useAnimatedStyle(() => ({
		opacity: 1 - Math.min(exit.value * 2.2, 1),
	}));
	const tagStyle = useAnimatedStyle(() => ({
		opacity: tag.value * (1 - Math.min(exit.value * 3, 1)),
	}));
	const lastStyle = useAnimatedStyle(() => ({
		transform: [
			{ translateX: -(RING_CENTER.x - VB.w / 2) * k * exit.value },
			{ scale: 1 + 1.4 * exit.value },
		],
	}));
	const leafStyle = useAnimatedStyle(() => ({
		transform: [
			{ scale: leaf.value },
			{ rotate: `${(leaf.value - 1) * 20}deg` },
		],
	}));

	const box = { width: W, height: H };
	const layer = [StyleSheet.absoluteFill];

	return (
		<Animated.View style={[styles.screen, screenStyle]}>
			{/* Dibuja bajo la barra de estado: el splash ocupa toda la pantalla */}
			{/* translucent/backgroundColor ya no están en los tipos de RN 0.88 pero Android los sigue leyendo */}
			<StatusBar
				{...({ translucent: true, backgroundColor: "transparent" } as object)}
				barStyle={isDark ? "light-content" : "dark-content"}
			/>
			<View style={box}>
				<Animated.View style={[layer, lettersStyle]}>
					<Svg width={W} height={H} viewBox={`0 0 ${VB.w} ${VB.h}`}>
						<AnimatedPath
							d={D_C1}
							animatedProps={c1Props}
							stroke={ink}
							strokeWidth={STROKE}
							strokeLinecap="round"
							fill="none"
							strokeDasharray={[LEN_C, LEN_C]}
						/>
						<AnimatedPath
							d={D_O}
							animatedProps={oProps}
							stroke={ink}
							strokeWidth={STROKE}
							strokeLinecap="round"
							fill="none"
							strokeDasharray={[LEN_O, LEN_O]}
						/>
						<AnimatedPath
							d={D_C2}
							animatedProps={c2Props}
							stroke={ink}
							strokeWidth={STROKE}
							strokeLinecap="round"
							fill="none"
							strokeDasharray={[LEN_C, LEN_C]}
						/>
					</Svg>
				</Animated.View>

				{/* Última letra = el ícono: anillo + brote */}
				<Animated.View
					style={[
						layer,
						lastStyle,
						{
							transformOrigin: `${RING_CENTER.x * k}px ${RING_CENTER.y * k}px`,
						},
					]}
				>
					<Svg width={W} height={H} viewBox={`0 0 ${VB.w} ${VB.h}`}>
						<AnimatedPath
							d={D_RING}
							animatedProps={ringProps}
							strokeWidth={STROKE}
							strokeLinecap="round"
							fill="none"
							strokeDasharray={[LEN_O, LEN_O]}
						/>
						<AnimatedPath
							d={glyphs[glyph]}
							animatedProps={glyphProps}
							fillRule="evenodd"
							transform={`translate(${RING_CENTER.x - GLYPH_SIZE / 2} ${RING_CENTER.y - GLYPH_SIZE / 2}) scale(${GLYPH_SIZE / 100})`}
						/>
					</Svg>
					<Animated.View
						style={[
							layer,
							leafStyle,
							{
								transformOrigin: `${LEAF_BASE.x * k}px ${LEAF_BASE.y * k}px`,
							},
						]}
					>
						<Svg width={W} height={H} viewBox={`0 0 ${VB.w} ${VB.h}`}>
							<Path
								d={D_LEAF}
								fill={colors.leaf}
								transform={`translate(${LEAF_BASE.x} ${LEAF_BASE.y}) rotate(28)`}
							/>
							<Path
								d="M0 -3 L0 -19"
								stroke={colors.leafRib}
								strokeWidth={1.3}
								strokeLinecap="round"
								transform={`translate(${LEAF_BASE.x} ${LEAF_BASE.y}) rotate(28)`}
							/>
						</Svg>
					</Animated.View>
				</Animated.View>
			</View>

			<Animated.View style={[styles.tagWrap, tagStyle]}>
				<Text style={[styles.tag, { color }]}>{label}</Text>
			</Animated.View>
		</Animated.View>
	);
};

const styles = StyleSheet.create({
	screen: {
		flex: 1,
		alignSelf: "stretch",
		alignItems: "center",
		justifyContent: "center",
	},
	tagWrap: {
		position: "absolute",
		bottom: 90,
		left: 0,
		right: 0,
		alignItems: "center",
	},
	tag: {
		fontSize: 13,
		fontWeight: "700",
		letterSpacing: 1.8,
		textTransform: "uppercase",
	},
});
