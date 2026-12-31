import type { ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions, type ViewStyle } from "react-native";
import Svg, { Circle, G, Line, Polygon } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ROOMY_WIDTH, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

// Motivo wixárika de marca (ojo de Dios y banda de triángulos), el mismo dibujo que coco-web. Son colores del dibujo,
// no de la interfaz: no van en la paleta.
const CREAM = "#F4F3EE";
// El ojo grande empieza y termina con el color de la app.
const roleLayers = (color: string) => [color, "#FFB547", "#FFFFFF", "#D6247E", "#F26A1B", color];
const WARM_LAYERS = ["#F26A1B", "#FFB547", "#D6247E", "#FFFFFF", "#1F9D8F", "#FFB547"];
const BAND = ["#F26A1B", "#FFB547", "#D6247E", "#1F9D8F"];
const TOP_BAND = 14;
const BOTTOM_BAND = 24;
const TIPS = [[-56, 0], [56, 0], [0, -56], [0, 56]];

const Ojo = ({ size, turn, colors, style }: { size: number; turn: number; colors: string[]; style: ViewStyle }) => (
	<View style={[styles.abs, style, { transform: [{ rotate: `${turn}deg` }] }]}>
		<Svg width={size} height={size} viewBox="-60 -60 120 120">
			<G stroke="#8E2A1E" strokeWidth={2.6} strokeLinecap="round">
				<Line x1={-56} y1={0} x2={56} y2={0} />
				<Line x1={0} y1={-56} x2={0} y2={56} />
			</G>
			{colors.map((color, k) => {
				const r = 46 * (1 - (k / colors.length) * 0.88);
				return <Polygon key={k} points={`0,${-r} ${r},0 0,${r} ${-r},0`} fill={color} stroke={CREAM} strokeWidth={0.6} strokeOpacity={0.5} />;
			})}
			{TIPS.map(([x, y]) => (
				<Circle key={`${x},${y}`} cx={x} cy={y} r={3.6} fill="#D6247E" />
			))}
		</Svg>
	</View>
);

const Band = ({ width, height, style }: { width: number; height: number; style: ViewStyle }) => {
	const count = Math.max(1, Math.round(width / 48));
	const w = width / count;
	return (
		<View style={[styles.abs, styles.band, style]} pointerEvents="none">
			<Svg width={width} height={height}>
				{Array.from({ length: count }, (_, i) => (
					<Polygon
						key={i}
						points={i % 2 === 0 ? `${i * w},${height} ${(i + 1) * w},${height} ${(i + 0.5) * w},0` : `${i * w},0 ${(i + 1) * w},0 ${(i + 0.5) * w},${height}`}
						fill={BAND[i % BAND.length]}
					/>
				))}
			</Svg>
		</View>
	);
};

/** Nombre y eslogan oficial de cada app (marca/identidad/IDENTIDAD.md). */
const BRANDS = {
	client: { label: "Cliente", slogan: "Pídelo, lo llevamos." },
	business: { label: "Negocios", slogan: "Publícalo, te lo piden." },
	driver: { label: "Repartidores", slogan: "Llévalo, gánalo." },
	admin: { label: "Administración", slogan: "" },
};
export type BrandRole = keyof typeof BRANDS;

/** Logo, app y eslogan. El splash de arranque aterriza en este logo. */
const Brand = ({ role }: { role: BrandRole }) => {
	const { colors } = useTheme();
	const color = colors[`${role}Bg`];
	const { label, slogan } = BRANDS[role];
	return (
		<View style={styles.brand}>
			<CocoWordmark width={230} color={color} label={label} />
			{!!slogan && <Text style={[styles.slogan, { color }]}>{slogan}</Text>}
		</View>
	);
};

/** Encabezado del formulario en tablet y computadora; la marca va encima solo si no hay panel a un lado. */
export const AuthHeader = ({ role, title }: { role: BrandRole; title: string }) => {
	const { colors } = useTheme();
	const wide = useIsWide();
	return (
		<>
			{!wide && <Brand role={role} />}
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
		</>
	);
};

/**
 * Acceso y registro en horizontal (computadora o tablet): la marca con sus adornos a la izquierda y el formulario a la
 * derecha. En teléfono y tablet vertical no dibuja nada alrededor.
 */
export const AuthFrame = ({ role, children }: { role: BrandRole; children: ReactNode }) => {
	const wide = useIsWide();
	const { width } = useWindowDimensions();
	const { colors, isDark } = useTheme();
	// La barra del sistema de la tablet tapa el borde de abajo: la banda va encima de ella.
	const insets = useSafeAreaInsets();
	const roomy = width >= ROOMY_WIDTH;
	const layers = roleLayers(colors[`${role}Bg`]);
	const [big, small] = roomy ? [520, 150] : [340, 100];
	// Los ojos de abajo suben con la banda; en tablet, además, se separan más de ella.
	const lift = insets.bottom + (roomy ? 0 : 48);
	// La estructura no cambia al girar la tablet: así no se pierde lo que se estaba escribiendo.
	return (
		<View style={[styles.frame, { backgroundColor: colors.backgroundLight }]}>
			{wide && (
				<View style={[styles.panel, { backgroundColor: isDark ? colors.inputBg : CREAM }]}>
					<Ojo size={big} turn={14} colors={layers} style={{ left: -big / 2, bottom: Math.round(42 - 0.18 * big) + lift }} />
					<Ojo size={small} turn={-12} colors={WARM_LAYERS} style={{ right: 40, top: 56 }} />
					<Ojo size={small / 2} turn={18} colors={layers} style={{ right: small, bottom: 96 + lift }} />
					<Brand role={role} />
				</View>
			)}
			{/* El formulario se desplaza entre las bandas: así nunca le tapan el final. */}
			<View style={[styles.form, wide && { paddingTop: TOP_BAND, paddingBottom: BOTTOM_BAND + insets.bottom }]}>{children}</View>
			{wide && <Band width={width} height={TOP_BAND} style={{ top: 0 }} />}
			{wide && <Band width={width} height={BOTTOM_BAND} style={{ bottom: insets.bottom }} />}
		</View>
	);
};

const styles = StyleSheet.create({
	frame: { flex: 1, flexDirection: "row" },
	panel: { width: "44%", alignItems: "center", justifyContent: "center", overflow: "hidden" },
	form: { flex: 1 },
	abs: { position: "absolute" },
	// Tenues: adornan sin competir con el formulario.
	band: { left: 0, opacity: 0.65 },
	brand: { alignItems: "center", marginBottom: Spacing.lg },
	slogan: { fontSize: 22, fontWeight: FontWeight.black, marginTop: -Spacing.md },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.black, textAlign: "center", marginBottom: Spacing.md },
});
