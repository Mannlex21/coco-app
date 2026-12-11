import React, { useEffect, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import Animated, {
	Easing,
	useAnimatedProps,
	useAnimatedStyle,
	useDerivedValue,
	useReducedMotion,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { useTheme } from "../hooks/useTheme";
import { COCO_LOADER_CYCLE_MS, loaderPhaseMs, msToLoaderCycleEnd, touchLoaderClock } from "../utils/loaderClock";

export { COCO_LOADER_CYCLE_MS, finishLoaderCycle } from "../utils/loaderClock";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

// Lienzo de 100 x 100. Mismo anillo del logotipo: centro (50, 56), radio 22.
const C = { x: 50, y: 56 };
const R = 22;
const STROKE = 11;
const LEN = 2 * Math.PI * R;
const GAP = 0.24; // apertura de la "C" (fracción de la vuelta)
const LEAF_BASE = { x: 62.7, y: 32.1 };

// La nuez y la hoja comparten estructura de curvas (M, C, C, Z) para poder
// transformar una en otra. Origen en la base; la nuez está centrada en (0,-7).
const NUT_PATH = [0, 0, 9.33, 0, 9.33, -14, 0, -14, -9.33, -14, -9.33, 0, 0, 0];
const LEAF_PATH = [0, 0, -7.2, -6, -6.7, -17.3, 0, -24, 6.7, -17.3, 7.2, -6, 0, 0];

// Tramos de la vuelta (ms): C quieta, C → o, o quieta, o → C. Suman COCO_LOADER_CYCLE_MS.
const HOLD_C = 350;
const TO_O = 1100;
const HOLD_O = 650;

const clamp01 = (v: number) => {
	"worklet";
	return Math.min(1, Math.max(0, v));
};

/** Avance de la animación (0 = "C con nuez", 1 = "o con brote") según la posición `ms` dentro de la vuelta. */
const phaseProgress = (ms: number) => {
	"worklet";
	const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
	const m = ms % (HOLD_C + TO_O + HOLD_O + TO_O);
	if (m < HOLD_C) return 0;
	if (m < HOLD_C + TO_O) return easeInOut((m - HOLD_C) / TO_O);
	if (m < HOLD_C + TO_O + HOLD_O) return 1;
	return 1 - easeInOut((m - HOLD_C - TO_O - HOLD_O) / TO_O);
};

interface Props {
	/** Color del rol: es el del arco que gira. */
	color: string;
	/** Descripción para lectores de pantalla (no se muestra texto bajo el anillo). */
	label?: string;
	/** Lado del anillo en px. */
	size?: number;
	/** true: cubre toda la pantalla con el fondo del tema; false: solo el anillo (para usarlo en línea). */
	fullScreen?: boolean;
	/**
	 * Versión que bloquea la pantalla sin sustituirla: cubre TODA la pantalla (también barra de
	 * estado y encabezado) con el color del tema, sin transparencia, y absorbe los toques.
	 * Tiene prioridad sobre `fullScreen`. Se controla con `visible`: al ocultarse espera a que
	 * termine la vuelta de la animación en curso (mínimo una vuelta completa) para que no se corte.
	 */
	overlay?: boolean;
	/** Solo con `overlay`: si el velo debe mostrarse (por defecto sí). */
	visible?: boolean;
	/**
	 * Solo con `overlay`: en vez de un Modal nativo, un velo normal sobre toda la pantalla. Úsalo en la raíz de la app
	 * (fuera de cualquier navegador): aparece en el mismo cuadro en que desaparece lo anterior (el splash), sin el
	 * retraso de abrir una ventana nativa, que se veía como un microcorte.
	 */
	root?: boolean;
}

/**
 * Loader de Coco: una "C con nuez" que gira y se cierra hasta ser la "o" del
 * logotipo, mientras la nuez sube del centro y brota como hoja. Luego vuelve a
 * abrirse y se repite. Se usa mientras se espera algo (por ahora, al iniciar
 * sesión); el splash de arranque es `CocoSplash`.
 */
const LoaderArt = ({ color, size }: { color: string; size: number }) => {
	const { colors } = useTheme();
	const reduced = useReducedMotion();

	// La animación sigue el reloj compartido de los loaders (utils/loaderClock): si otro loader tomó el relevo, continúa
	// en la misma posición en vez de reiniciarse. `t` es la posición dentro de la vuelta, en ms.
	const [phase0] = useState(() => {
		touchLoaderClock();
		return loaderPhaseMs();
	});
	const t = useSharedValue(phase0);

	useEffect(() => {
		touchLoaderClock();
		const id = setInterval(touchLoaderClock, 200);
		return () => {
			touchLoaderClock();
			clearInterval(id);
		};
	}, []);

	useEffect(() => {
		if (reduced) return;
		// Una vuelta exacta: al reiniciar, t vuelve a phase0, que es la misma posición (módulo la vuelta), sin salto.
		t.value = phase0;
		t.value = withRepeat(withTiming(phase0 + COCO_LOADER_CYCLE_MS, { duration: COCO_LOADER_CYCLE_MS, easing: Easing.linear }), -1, false);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [reduced]);

	// 0 = "C con nuez", 1 = "o con brote"
	const p = useDerivedValue(() => (reduced ? 1 : phaseProgress(t.value)));

	// La "C" se cierra (la apertura baja a 0) y da una vuelta completa.
	const ringProps = useAnimatedProps(() => {
		const g = GAP * (1 - clamp01(p.value / 0.85));
		return { strokeDashoffset: LEN * g };
	});
	const ringStyle = useAnimatedStyle(() => {
		const g = GAP * (1 - clamp01(p.value / 0.85));
		// La apertura se centra a la derecha al inicio y gira con la letra.
		return { transform: [{ rotate: `${360 * p.value + g * 180}deg` }] };
	});

	// La nuez sale del centro, se desplaza al borde y se afila hasta ser hoja.
	const seedProps = useAnimatedProps(() => {
		const q = clamp01((p.value - 0.4) / 0.6);
		const m = NUT_PATH.map((v, i) => v + (LEAF_PATH[i] - v) * q);
		const d = `M${m[0]} ${m[1]} C${m[2]} ${m[3]} ${m[4]} ${m[5]} ${m[6]} ${m[7]} C${m[8]} ${m[9]} ${m[10]} ${m[11]} ${m[12]} ${m[13]} Z`;
		const x = C.x + (LEAF_BASE.x - C.x) * q;
		const y = C.y + 7 + (LEAF_BASE.y - C.y - 7) * q;
		return { d, transform: [{ translateX: x }, { translateY: y }, { rotate: `${28 * q}deg` }] } as any;
	});

	const k = size / 100;
	const layer = [StyleSheet.absoluteFill];
	const box = { width: size, height: size };

	const loader = (
		<View style={styles.center}>
			<View style={box}>
				<Animated.View
					style={[
						layer,
						ringStyle,
						{ transformOrigin: `${C.x * k}px ${C.y * k}px` },
					]}
				>
					<Svg width={size} height={size} viewBox="0 0 100 100">
						<AnimatedCircle
							cx={C.x}
							cy={C.y}
							r={R}
							stroke={color}
							strokeWidth={STROKE}
							strokeLinecap="round"
							fill="none"
							strokeDasharray={[LEN, LEN]}
							animatedProps={ringProps}
						/>
					</Svg>
				</Animated.View>

				<Svg width={size} height={size} viewBox="0 0 100 100" style={layer}>
					<AnimatedPath fill={colors.leaf} animatedProps={seedProps} />
				</Svg>
			</View>

		</View>
	);

	return loader;
};

export const CocoLoader: React.FC<Props> = ({
	color,
	label,
	size = 112,
	fullScreen = true,
	overlay = false,
	visible = true,
	root = false,
}) => {
	const { colors } = useTheme();
	// La animación vive en LoaderArt: así arranca justo cuando el velo aparece y su fase coincide con el conteo de LoaderModal.
	const art = <LoaderArt color={color} size={size} />;
	if (overlay) {
		return (
			<LoaderModal visible={visible} root={root}>
				<View
					style={[styles.overlay, { backgroundColor: colors.backgroundLight }]}
					accessibilityViewIsModal
					accessibilityLabel={label ?? "Cargando"}
				>
					{art}
				</View>
			</LoaderModal>
		);
	}
	if (!fullScreen) return art;
	return <View style={[styles.screen, { backgroundColor: colors.backgroundLight }]}>{art}</View>;
};

/**
 * Modal a pantalla completa que se mantiene hasta cerrar una vuelta de la animación: dura lo que tarde la carga real
 * (sin máximo), pero si fue corta se muestra una vuelta entera y, si fue larga, se cierra al final de la vuelta en curso.
 */
const LoaderModal = ({ visible, root, children }: { visible: boolean; root: boolean; children: React.ReactNode }) => {
	const [shown, setShown] = useState(visible);
	useEffect(() => {
		if (visible) {
			setShown(true);
			return;
		}
		if (!shown) return;
		const remaining = msToLoaderCycleEnd();
		if (remaining <= 0) {
			setShown(false);
			return;
		}
		const t = setTimeout(() => setShown(false), remaining);
		return () => clearTimeout(t);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [visible]);
	if (root) return shown ? <View style={styles.rootVeil}>{children}</View> : null;
	return (
		<Modal visible={shown} transparent animationType="none" statusBarTranslucent onRequestClose={() => {}}>
			{children}
		</Modal>
	);
};

const styles = StyleSheet.create({
	screen: { flex: 1, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
	overlay: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	center: { alignItems: "center", justifyContent: "center" },
	rootVeil: { ...StyleSheet.absoluteFill as object, zIndex: 1000, elevation: 1000 },
});
