import lightPalette from "./colors.light.json";
import darkPalette from "./colors.dark.json";

export interface ColorPalette {
	// 1. Colores de Marca / Roles
	clientBg: string;
	businessBg: string;
	driverBg: string;
	/** Grafito de la app de administración. */
	adminBg: string;

	// 2. Colores de Interfaz (Estructura)
	businessLight: string;
	clientLight: string;
	backgroundLight: string;
	surfaceLight: string;
	borderLight: string;
	/** Borde con más contraste: campos, botones outline y elementos flotantes. */
	borderStrong: string;
	inputBg: string;
	/** Fondo de elementos flotantes (barra inferior); sin sombra, se separan por borde. */
	floatingBg: string;

	// 3. Tipografía
	textPrimaryLight: string;
	textSecondaryLight: string;
	textOnPrimary: string;
	/** Letra sobre rojo y sobre el grafito de Admin: en modo claro piden letra blanca. */
	textOnStrong: string;
	/** Blanco en los dos temas: sobre fotos y velos oscuros, y el círculo del interruptor. */
	white: string;

	// Marca y superposiciones
	/** Hoja / nuez del logotipo. */
	leaf: string;
	leafRib: string;
	/** Fondo que oscurece lo de atrás (modales, menús). */
	scrim: string;
	/** Color base de sombras. */
	shadow: string;

	// 4. Colores Semánticos (Estados)
	success: string;
	successLight: string;
	error: string;
	errorLight: string;
	warning: string;
	warningLight: string;
	info: string;
	infoLight: string;
	/** Aviso de notificación dentro de la app (solo Expo Go). */
	notification: string;
}
// La paleta vive en JSON fijos (colors.light.json / colors.dark.json): cambia los
// valores allí y toda la app los toma sin tocar código.

const { _nota: _l, ...LightTheme } = lightPalette;
const { _nota: _d, ...DarkTheme } = darkPalette;

export const Colors = {
	light: LightTheme satisfies ColorPalette,
	dark: DarkTheme satisfies ColorPalette,
};

// --- TIPOGRAFÍA Y MEDIDAS (Se quedan exactamente igual) ---

export const Spacing = {
	xs: 4,
	sm: 8,
	md: 16,
	lg: 24,
	xl: 32,
	xxl: 48,
};

// Sol 5: todo mide 8; solo la barra flotante usa "full".
export const BorderRadius = {
	sm: 8,
	md: 8,
	lg: 8,
	xl: 12,
	full: 9999,
};

/** Borde de una hoja inferior: en oscuro la sombra no se ve y el borde es lo que la separa del velo. */
export const SheetEdge = {
	borderWidth: 1,
	borderBottomWidth: 0,
	borderTopLeftRadius: BorderRadius.xl,
	borderTopRightRadius: BorderRadius.xl,
};

export const FontSize = {
	xs: 11,
	sm: 12,
	md: 14,
	lg: 16,
	xl: 18,
	xxl: 20,
	title: 22,
	hero: 28,
};

export const FontWeight = {
	regular: "400" as const,
	medium: "500" as const,
	semibold: "600" as const,
	bold: "700" as const,
	black: "900" as const,
};

// Sol 5: sin sombras en ningún elemento, ni los flotantes (se separan por borde).
const NO_SHADOW = {
	shadowColor: Colors.light.shadow,
	shadowOffset: { width: 0, height: 0 },
	shadowOpacity: 0,
	shadowRadius: 0,
	elevation: 0,
};

export const Shadow = {
	sm: NO_SHADOW,
	md: NO_SHADOW,
	lg: NO_SHADOW,
	xl: NO_SHADOW,
};
