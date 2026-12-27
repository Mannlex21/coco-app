import { useEffect, useState } from "react";
import { Image, ImageStyle, LayoutChangeEvent, Platform, StyleProp, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

const COVER_DEFAULT = require("../assets/business-cover-default.png");
// En web `undefined` no quita el ancho ni el alto originales de la imagen: hace falta `auto`.
const UNSET = Platform.OS === "web" ? ("auto" as const) : undefined;
const NATURAL_SIZE = { width: UNSET, height: UNSET };

interface Props {
	/** Imagen del negocio; sin ella (o si no carga) se muestra la imagen por defecto de Coco. */
	uri?: string | null;
	kind: "logo" | "cover";
	style?: StyleProp<ImageStyle>;
	/** La imagen propia no cargó y se ve la de por defecto. */
	onFail?: () => void;
}

/**
 * Logo o portada de un negocio con imagen por defecto: así ninguna lista ni encabezado queda vacío.
 * El logo por defecto es un icono de tienda en grises (vectorial, siempre nítido); la portada, una imagen.
 */
export const BusinessImage = ({ uri, kind, style, onFail }: Props) => {
	const [failed, setFailed] = useState(false);
	const [size, setSize] = useState(0);
	// Si el negocio cambia su imagen, vuelve a intentar con la nueva.
	useEffect(() => setFailed(false), [uri]);

	if (uri && !failed) {
		return <Image source={{ uri }} style={style} resizeMode="cover" onError={() => { setFailed(true); onFail?.(); }} />;
	}
	// Una imagen incluida en la app trae su tamaño original y anularía la proporción que pida quien la usa.
	if (kind === "cover") return <Image source={COVER_DEFAULT} style={[NATURAL_SIZE, style]} resizeMode="cover" />;

	const onLayout = (e: LayoutChangeEvent) => setSize(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height));
	return (
		<View
			style={[{ backgroundColor: "#F2F2F0", alignItems: "center", justifyContent: "center" }, style as StyleProp<ViewStyle>]}
			onLayout={onLayout}
		>
			{size > 0 && <Ionicons name="storefront" size={Math.round(size * 0.5)} color="#8C8C89" />}
		</View>
	);
};
