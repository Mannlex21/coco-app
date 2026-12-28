import { ImageBackground, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { ctaLabel } from "@coco/shared/hooks/supabase/useAds";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** URL o archivo local (vista previa). */
	imageUrl?: string | null;
	title: string;
	body: string;
	cta: string;
	onPress?: () => void;
}

/**
 * Banner de un negocio (960 × 408). Título, texto y botón van sobre la imagen; el 15 % derecho queda libre. Lo usan el
 * Inicio del cliente, la vista previa del negocio y la revisión del administrador.
 */
export const AdBanner = ({ imageUrl, title, body, cta, onPress }: Props) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			activeOpacity={0.9}
			onPress={onPress}
			disabled={!onPress}
			accessibilityRole={onPress ? "button" : undefined}
			accessibilityLabel={`Anuncio: ${title}. ${body}`}
			style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
		>
			<ImageBackground source={imageUrl ? { uri: imageUrl } : undefined} style={styles.image} resizeMode="cover">
				<View style={styles.shade}>
					<Text style={styles.tag}>Anuncio</Text>
					<View style={styles.copy}>
						<Text numberOfLines={2} style={styles.title}>{title || "Título del anuncio"}</Text>
						{!!body && <Text numberOfLines={1} style={styles.body}>{body}</Text>}
						<View style={styles.cta}>
							<Text numberOfLines={1} style={styles.ctaText}>{ctaLabel(cta)}</Text>
						</View>
					</View>
				</View>
			</ImageBackground>
		</TouchableOpacity>
	);
};

// Blanco fijo sobre un velo oscuro: se lee con cualquier foto, en claro y en oscuro.
const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, overflow: "hidden" },
	image: { width: "100%", aspectRatio: 960 / 408, backgroundColor: "#4A4540" },
	shade: { flex: 1, backgroundColor: "rgba(0,0,0,0.38)", padding: Spacing.md, justifyContent: "space-between", paddingRight: "15%" },
	tag: { alignSelf: "flex-start", color: "#FFFFFF", fontSize: FontSize.xs, fontWeight: FontWeight.semibold, backgroundColor: "rgba(0,0,0,0.45)", paddingHorizontal: 6, borderRadius: 4, overflow: "hidden" },
	copy: { gap: 2 },
	title: { color: "#FFFFFF", fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	body: { color: "#FFFFFF", fontSize: FontSize.sm },
	cta: { alignSelf: "flex-start", marginTop: 4, backgroundColor: "#FFFFFF", borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, paddingVertical: 4 },
	ctaText: { color: "#1C1917", fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
