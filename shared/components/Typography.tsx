import React from "react";
import {
	StyleSheet,
	Text as RNText,
	TextInput as RNTextInput,
	type StyleProp,
	type TextInputProps,
	type TextProps,
	type TextStyle,
} from "react-native";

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
export const withInter = (style: StyleProp<TextStyle>): StyleProp<TextStyle> => {
	const flat = StyleSheet.flatten(style) ?? {};
	if (flat.fontFamily) return style;
	const { fontWeight, fontStyle, ...rest } = flat;
	return {
		...rest,
		fontFamily: fontStyle === "italic" ? ITALIC : FAMILY[weightKey(fontWeight)],
	};
};

export type Text = RNText;
export const Text = ({ style, ...props }: TextProps & { ref?: React.Ref<RNText> }) => (
	<RNText {...props} style={withInter(style)} />
);

export type TextInput = RNTextInput;
export const TextInput = ({
	style,
	...props
}: TextInputProps & { ref?: React.Ref<RNTextInput> }) => (
	<RNTextInput {...props} style={withInter(style)} />
);
