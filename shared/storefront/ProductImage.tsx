import { useState } from "react";
import { Image, StyleSheet, View, type ImageStyle, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	uri?: string | null;
	style?: StyleProp<ImageStyle>;
	iconSize?: number;
}

/** Foto de un producto u opción; sin ella, o si no carga, el relleno gris con una caja (nunca un hueco en blanco). */
export const ProductImage = ({ uri, style, iconSize = 40 }: Props) => {
	const { colors } = useTheme();
	const [failed, setFailed] = useState<string | null>(null);

	if (uri && uri !== failed) {
		return <Image source={{ uri }} style={style} onError={() => setFailed(uri)} />;
	}
	return (
		<View style={[styles.empty, { backgroundColor: colors.inputBg }, style as StyleProp<ViewStyle>]}>
			<Ionicons name="cube-outline" size={iconSize} color={colors.textSecondaryLight} />
		</View>
	);
};

const styles = StyleSheet.create({ empty: { alignItems: "center", justifyContent: "center" } });
