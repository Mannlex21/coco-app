import { ComponentProps, ReactNode, useEffect, useState } from "react";
import { Image, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BorderRadius, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** `list`: foto al lado; `cover`: foto arriba (cuadrículas). Igual que las tarjetas de negocios del cliente. */
	layout?: "list" | "cover";
	/** Sin `image` la tarjeta no lleva foto (grupos, secciones). Sin `uri` o si no carga, se ve el icono. */
	image?: { uri?: string | null; icon: ComponentProps<typeof Ionicons>["name"] };
	/** Lado de la foto en `list` (por omisión 88). */
	imageSize?: number;
	/** Se dibuja sobre la foto (p. ej. un botón de agregar). */
	imageOverlay?: ReactNode;
	/** Al otro costado de la tarjeta, en `list` (menú, borrar…). */
	trailing?: ReactNode;
	onPress?: () => void;
	onLongPress?: () => void;
	style?: StyleProp<ViewStyle>;
	children: ReactNode;
}

/**
 * Tarjeta de los catálogos del negocio. Comparte diseño con `BusinessCard` del cliente: superficie con borde fino,
 * esquinas redondeadas, foto de 88 px al lado (o 16:9 arriba) y el contenido con la separación de siempre.
 */
export const CatalogCard = ({ layout = "list", image, imageSize = 88, imageOverlay, trailing, onPress, onLongPress, style, children }: Props) => {
	const { colors } = useTheme();
	const [failed, setFailed] = useState(false);
	// Si cambia la foto, vuelve a intentar cargarla.
	useEffect(() => setFailed(false), [image?.uri]);

	const picture = image && (
		<View
			style={[
				layout === "cover" ? styles.cover : { width: imageSize, height: imageSize, borderRadius: BorderRadius.md },
				styles.picture,
				{ backgroundColor: colors.borderLight },
			]}
		>
			{image.uri?.trim() && !failed ? (
				<Image source={{ uri: image.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFailed(true)} />
			) : (
				<Ionicons name={image.icon} size={layout === "cover" ? 44 : Math.round(imageSize * 0.4)} color={colors.textSecondaryLight} />
			)}
			{imageOverlay}
		</View>
	);

	return (
		<TouchableOpacity
			activeOpacity={0.85}
			onPress={onPress}
			onLongPress={onLongPress}
			disabled={!onPress && !onLongPress}
			style={[
				styles.card,
				layout === "list" && styles.list,
				{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
				style,
			]}
		>
			{picture}
			<View style={[styles.body, layout === "list" ? styles.listBody : styles.coverBody]}>{children}</View>
			{layout === "list" && trailing}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	card: { borderRadius: BorderRadius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", marginBottom: Spacing.sm },
	list: { flexDirection: "row", alignItems: "center", gap: Spacing.md, padding: Spacing.md },
	picture: { overflow: "hidden", alignItems: "center", justifyContent: "center" },
	cover: { width: "100%", aspectRatio: 16 / 9 },
	body: { gap: 3 },
	listBody: { flex: 1 },
	coverBody: { padding: Spacing.md, flex: 1 },
});
