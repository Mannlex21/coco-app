import React from "react";
import {
	Platform,
	StyleSheet,
	Text as RNText,
	TextInput as RNTextInput,
	type StyleProp,
	type TextInputProps,
	type TextProps,
	type TextStyle,
} from "react-native";
import { TABLET_FONT_SCALE, useIsTablet } from "../hooks/useIsTablet";

// Inter en pesos 400-900. Android no elige el peso de una fuente variable, así que cada
// peso es su propia familia; aquí se traduce el `fontWeight` de los estilos a su familia.
const FAMILY: Record<string, string> = {
	"400": "Inter_400Regular",
	"500": "Inter_500Medium",
	"600": "Inter_600SemiBold",
	"700": "Inter_700Bold",
	"800": "Inter_800ExtraBold",
	"900": "Inter_900Black",
};
const ITALIC = "Inter_400Regular_Italic";

const weightKey = (w: TextStyle["fontWeight"]): string => {
	if (w === undefined || w === "normal") return "400";
	if (w === "bold") return "700";
	const n = Math.round(Number(w) / 100) * 100;
	return String(Math.min(900, Math.max(400, n || 400)));
};

/** Aplica Inter al estilo, salvo que ya traiga su propia `fontFamily`. */
export const withInter = (style: StyleProp<TextStyle>, scale = 1): StyleProp<TextStyle> => {
	const flat = StyleSheet.flatten(style) ?? {};
	// En tablet todos los textos crecen por igual (solo los que declaran tamaño: los demás heredan del padre).
	const sized: TextStyle = {
		...flat,
		...(scale !== 1 && flat.fontSize != null && { fontSize: flat.fontSize * scale }),
		...(scale !== 1 && flat.lineHeight != null && { lineHeight: flat.lineHeight * scale }),
	};
	if (flat.fontFamily) return scale === 1 ? style : sized;
	const { fontWeight, fontStyle, ...rest } = sized;
	return {
		...rest,
		fontFamily: fontStyle === "italic" ? ITALIC : FAMILY[weightKey(fontWeight)],
	};
};

/** Para montos: nunca se salen de su espacio, la letra se achica. Su contenedor debe poder encogerse (`flexShrink`). */
export const FIT_LINE = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.5 } as const;

/**
 * Texto de botón: una línea y la letra se achica hasta caber. Los muy largos (y la web, que no achica la letra)
 * usan dos líneas; nunca más.
 */
export const fitButtonText = (title: string) => ({
	numberOfLines: Platform.OS === "web" || title.length > 24 ? 2 : 1,
	adjustsFontSizeToFit: true,
	minimumFontScale: 0.7,
});

export type Text = RNText;
export const Text = ({ style, ...props }: React.ComponentProps<typeof RNText>) => {
	const scale = useIsTablet() ? TABLET_FONT_SCALE : 1;
	return <RNText {...props} style={withInter(style, scale)} />;
};

export type TextInput = RNTextInput;
/** Solo tipografía. Para un campo de formulario se usa `InputField`. */
export const TextInput = ({
	style,
	...props
}: React.ComponentProps<typeof RNTextInput>) => {
	const scale = useIsTablet() ? TABLET_FONT_SCALE : 1;
	return <RNTextInput {...props} style={withInter(style, scale)} />;
};
