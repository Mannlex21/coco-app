import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	Keyboard,
	StatusBar,
	StyleSheet,
	View,
	useWindowDimensions,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import Svg, { Path } from "react-native-svg";
import Animated, {
	Easing,
	useAnimatedProps,
	useAnimatedStyle,
	useReducedMotion,
	useSharedValue,
	withDelay,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useTheme } from "../hooks/useTheme";
import type { SplashTarget } from "../hooks/useBootSplash";
import { COCO_LOADER_O_PHASE_MS, startLoaderAt } from "../utils/loaderClock";
import { COCO_LOADER_CENTER, COCO_LOADER_SIZE } from "./CocoLoader";
import { useSplashCover, wordmarkLabelStyle, wordmarkSlot } from "./CocoWordmark";
import glyphs from "../config/cocoGlyphs.json";

const AnimatedPath = Animated.createAnimatedComponent(Path);

// Geometría en un lienzo de 300 x 120 (ver splash aprobado en Sol 5).
const VB = { w: 300, h: 120 };
const STROKE = 13;
const LOADER_STROKE = 11;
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
};
const EXIT_MS = 750;
// Desde el acceso, el fondo tapa el formulario antes de que "coco" termine de moverse.
const COVER_MS = 250;
// Al iniciar sesión, en dos tiempos: la "o" va al centro en horizontal y después baja creciendo.
const SLIDE_MS = 450;
const GROW_MS = 550;

/** Posición y tamaño en la ventana; `null` si la vista no existe o aún no se ha dibujado. */
const measure = (node: React.ComponentRef<typeof View> | null) =>
	new Promise<{ x: number; y: number; w: number; h: number } | null>((resolve) => {
		if (!node) return resolve(null);
		node.measureInWindow((x, y, w, h) => resolve(w > 0 ? { x, y, w, h } : null));
	});

export type CocoGlyphKey = keyof typeof glyphs;

interface Props {
	/** Color del rol: última letra y etiqueta. */
	color: string;
	/** Símbolo de la app dentro del anillo. */
	glyph: CocoGlyphKey;
	/** Nombre del rol que se muestra bajo el logo (ej. "Negocios"). */
	label: string;
	/**
	 * Salida del splash. "login": "coco" sube hasta el logo del acceso, que debe estar dibujado debajo. "loader":
	 * "coc" se desvanece y la "o" pasa al sitio del loader. `null`: "coco" espera quieto hasta saberlo.
	 */
	target: SplashTarget;
	/**
	 * Salida al iniciar sesión: empieza ya dibujado sobre el logo del acceso; "coc" se desvanece mientras la "o" va al
	 * centro en horizontal y luego baja creciendo hasta el loader. Requiere `target="loader"`.
	 */
	fromLogin?: boolean;
	/** Se llama cuando termina la animación. */
	onFinish: () => void;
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

export const CocoSplash: React.FC<Props> = ({ color, label, glyph, target, fromLogin = false, onFinish }) => {
	const { colors, isDark } = useTheme();
	const { width: winW } = useWindowDimensions();
	const reduced = useReducedMotion();
	const drawn = reduced || fromLogin;

	const bg = colors.backgroundLight;
	const ink = colors.textPrimaryLight;
	const W = Math.min(winW * 0.78, 360);
	const H = (W * VB.h) / VB.w;
	const k = W / VB.w;

	const c1 = usePhase(T.c1, 550, drawn);
	const o = usePhase(T.o, 550, drawn);
	const c2 = usePhase(T.c2, 550, drawn);
	const ring = usePhase(T.ring, 600, drawn);
	const tag = usePhase(T.tag, 500, drawn);

	const leaf = useSharedValue(drawn ? 1 : 0);
	const exit = useSharedValue(0);
	const cover = useSharedValue(0);
	// Segundo tiempo de la salida desde el acceso (el primero es `exit`).
	const rise = useSharedValue(0);
	// Recorrido de la salida. `x`, `y`, `scale`, `labelX` y `labelY` son el sitio del logo del acceso respecto al splash.
	const to = useSharedValue({ mode: "none" as "none" | "login" | "loader" | "fade" | "fromLogin", x: 0, y: 0, scale: 1, labelX: 0, labelY: 0 });

	const logoRef = useRef<React.ComponentRef<typeof View>>(null);
	const tagRef = useRef<React.ComponentRef<typeof View>>(null);
	const [due, setDue] = useState(false);
	const leaving = useRef(false);
	const endTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

	/** Dónde está el logo del acceso respecto al del splash; `null` si no hay acceso en pantalla. */
	const measureLogin = async () => {
		const [from, mark, fromTag, toTag] = await Promise.all(
			[logoRef.current, wordmarkSlot.mark, tagRef.current, wordmarkSlot.label].map(measure),
		);
		if (!from || !mark || !fromTag || !toTag) return null;
		return {
			x: mark.x + mark.w / 2 - (from.x + from.w / 2),
			y: mark.y + mark.h / 2 - (from.y + from.h / 2),
			scale: mark.w / from.w,
			// En horizontal (tablet y computadora) el logo del acceso está a un lado, no al centro.
			labelX: toTag.x + toTag.w / 2 - (fromTag.x + fromTag.w / 2),
			labelY: toTag.y - fromTag.y,
		};
	};

	const endLoader = () => {
		startLoaderAt(COCO_LOADER_O_PHASE_MS);
		onFinish();
	};

	useLayoutEffect(() => {
		// Desde el acceso, su logo sigue visible hasta que el del splash está colocado encima.
		if (!fromLogin) useSplashCover.setState({ covered: true });
		return () => useSplashCover.setState({ covered: false });
	}, [fromLogin]);

	useEffect(() => {
		if (!fromLogin) return;
		if (reduced) return endLoader();
		const frame = requestAnimationFrame(async () => {
			const at = await measureLogin();
			to.value = { x: 0, y: 0, scale: 1, labelX: 0, labelY: 0, ...at, mode: "fromLogin" };
			useSplashCover.setState({ covered: true });
			Keyboard.dismiss();
			cover.value = withTiming(1, { duration: COVER_MS });
			exit.value = withTiming(1, { duration: SLIDE_MS, easing: EXIT_EASE });
			rise.value = withDelay(SLIDE_MS, withTiming(1, { duration: GROW_MS, easing: EXIT_EASE }));
			endTimer.current = setTimeout(endLoader, SLIDE_MS + GROW_MS);
		});
		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(endTimer.current);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (fromLogin) return;
		if (!reduced) {
			leaf.value = withDelay(
				T.leaf,
				withSpring(1, { damping: 7, stiffness: 120, mass: 0.8 }),
			);
		}
		const id = setTimeout(() => setDue(true), reduced ? 800 : T.exit);
		return () => {
			clearTimeout(id);
			clearTimeout(endTimer.current);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (fromLogin || !due || !target || leaving.current) return;
		leaving.current = true;

		const end = () => {
			if (target === "loader") startLoaderAt(COCO_LOADER_O_PHASE_MS);
			onFinish();
		};
		const run = async () => {
			if (reduced) return end();
			if (target === "loader") {
				to.value = { ...to.value, mode: "loader" };
			} else {
				const at = await measureLogin();
				to.value = at ? { ...at, mode: "login" } : { ...to.value, mode: "fade" };
			}
			exit.value = withTiming(1, { duration: EXIT_MS, easing: EXIT_EASE });
			endTimer.current = setTimeout(end, EXIT_MS);
		};
		run();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [due, target]);

	const useDash = (p: typeof c1, len: number) =>
		useAnimatedProps(() => ({ strokeDashoffset: len * (1 - p.value) }));
	const c1Props = useDash(c1, LEN_C);
	const oProps = useDash(o, LEN_O);
	const c2Props = useDash(c2, LEN_C);
	// Hacia el loader el trazo adelgaza hasta el grosor del anillo que gira.
	const ringProps = useAnimatedProps(() => ({
		strokeDashoffset: LEN_O * (1 - ring.value),
		strokeWidth:
			STROKE -
			(STROKE - LOADER_STROKE) *
				(to.value.mode === "loader" ? exit.value : to.value.mode === "fromLogin" ? rise.value : 0),
	}));

	const glyphProps = useAnimatedProps(() => ({
		opacity: Math.min(leaf.value, 1),
	}));
	// El loader no lleva la nervadura de la hoja.
	const ribProps = useAnimatedProps(() => ({
		opacity: to.value.mode === "loader" ? 1 - exit.value : to.value.mode === "fromLogin" ? 1 - rise.value : 1,
	}));

	const bgStyle = useAnimatedStyle(() => ({
		opacity:
			fromLogin && to.value.mode === "none"
				? 0
				: to.value.mode === "fromLogin"
				? cover.value
				: to.value.mode === "login" || to.value.mode === "fade"
					? 1 - exit.value
					: 1,
	}));
	const logoStyle = useAnimatedStyle(() => {
		const { mode, x, y, scale } = to.value;
		// 0 = en el centro, 1 = sobre el logo del acceso (desde el acceso se queda ahí: solo se mueve la "o").
		const e = mode === "login" ? exit.value : mode === "fromLogin" ? 1 : 0;
		return {
			// Desde el acceso no se ve hasta haberlo medido.
			opacity: mode === "fade" ? 1 - exit.value : fromLogin && mode === "none" ? 0 : 1,
			transform: [{ translateX: x * e }, { translateY: y * e }, { scale: 1 + (scale - 1) * e }],
		};
	});
	const lettersStyle = useAnimatedStyle(() => ({
		opacity: to.value.mode === "loader" || to.value.mode === "fromLogin" ? 1 - Math.min(exit.value * 2.2, 1) : 1,
	}));
	const lastStyle = useAnimatedStyle(() => {
		const { mode, x, y, scale } = to.value;
		// El anillo del splash mide 22·k de radio; el del loader, 22 en una caja de 100 escalada a su tamaño.
		const loaderScale = COCO_LOADER_SIZE / 100 / k;
		const loaderY = ((COCO_LOADER_CENTER.y - 50) * COCO_LOADER_SIZE) / 100;
		const ringX = (RING_CENTER.x - VB.w / 2) * k;
		if (mode === "fromLogin") {
			// Sitio y tamaño de la "o" en pantalla, deshaciendo después el movimiento de la caja que la contiene.
			const screenX = (x + scale * ringX) * (1 - exit.value);
			const screenY = y + (loaderY - y) * rise.value;
			const size = scale + (loaderScale - scale) * rise.value;
			return {
				transform: [
					{ translateX: (screenX - x) / scale - ringX },
					{ translateY: (screenY - y) / scale },
					{ scale: size / scale },
				],
			};
		}
		const e = mode === "loader" ? exit.value : 0;
		return {
			transform: [{ translateX: -ringX * e }, { translateY: loaderY * e }, { scale: 1 + (loaderScale - 1) * e }],
		};
	});
	const tagStyle = useAnimatedStyle(() => {
		const { mode, labelX, labelY } = to.value;
		const e = mode === "login" ? exit.value : mode === "fromLogin" ? 1 : 0;
		const fades = mode === "loader" || mode === "fade" || mode === "fromLogin";
		return {
			opacity:
				fromLogin && mode === "none" ? 0 : tag.value * (fades ? 1 - Math.min(exit.value * (mode === "fromLogin" ? 1 : 3), 1) : 1),
			transform: [{ translateX: labelX * e }, { translateY: labelY * e }],
		};
	});
	// Al subir, la etiqueta pasa del color del rol al gris que tiene en el acceso.
	const gray = () => {
		"worklet";
		return to.value.mode === "login" ? exit.value : to.value.mode === "fromLogin" ? 1 : 0;
	};
	const tagColorStyle = useAnimatedStyle(() => ({ opacity: 1 - gray() }));
	const tagGrayStyle = useAnimatedStyle(() => ({ opacity: gray() }));
	const leafStyle = useAnimatedStyle(() => ({
		transform: [
			{ scale: leaf.value },
			{ rotate: `${(leaf.value - 1) * 20}deg` },
		],
	}));

	const box = { width: W, height: H };
	const layer = [StyleSheet.absoluteFill];

	return (
		<View style={styles.screen}>
			{/* Dibuja bajo la barra de estado: el splash ocupa toda la pantalla */}
			{/* translucent/backgroundColor ya no están en los tipos de RN 0.88 pero Android los sigue leyendo */}
			<StatusBar
				{...({ translucent: true, backgroundColor: "transparent" } as object)}
				barStyle={isDark ? "light-content" : "dark-content"}
			/>
			<Animated.View style={[layer, bgStyle, { backgroundColor: bg }]} />
			{/* La medida se toma de una vista sin transformar; la que se mueve va dentro. */}
			<View ref={logoRef} collapsable={false} style={box}>
				<Animated.View style={[box, logoStyle]}>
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
								stroke={color}
								strokeLinecap="round"
								fill="none"
								strokeDasharray={[LEN_O, LEN_O]}
							/>
							<AnimatedPath
								d={glyphs[glyph]}
								animatedProps={glyphProps}
								fill={color}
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
								<AnimatedPath
									animatedProps={ribProps}
									d="M0 -3 L0 -19"
									stroke={colors.leafRib}
									strokeWidth={1.3}
									strokeLinecap="round"
									transform={`translate(${LEAF_BASE.x} ${LEAF_BASE.y}) rotate(28)`}
								/>
							</Svg>
						</Animated.View>
					</Animated.View>
				</Animated.View>
			</View>

			<Animated.View style={[styles.tagWrap, tagStyle]}>
				<View ref={tagRef} collapsable={false}>
					<Animated.View style={tagColorStyle}>
						<Text style={[wordmarkLabelStyle, { color }]}>{label}</Text>
					</Animated.View>
					<Animated.View style={[styles.tagGray, tagGrayStyle]}>
						<Text style={[wordmarkLabelStyle, { color: colors.textSecondaryLight }]}>{label}</Text>
					</Animated.View>
				</View>
			</Animated.View>
		</View>
	);
};

const styles = StyleSheet.create({
	screen: {
		...(StyleSheet.absoluteFill as object),
		zIndex: 999,
		elevation: 999,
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
	tagGray: {
		position: "absolute",
		left: 0,
		right: 0,
		top: 0,
	},
});
