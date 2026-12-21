import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from "react-native";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { usePrivateMediaUrl } from "@coco/shared/hooks/supabase/usePrivateMediaUrl";

/**
 * Miniatura de un comprobante; al tocarla se abre a pantalla completa.
 * `src` es la ruta en el bucket privado (se firma aquí) o una URL pública antigua.
 */
export const ReceiptThumb = ({ src, label = "Comprobante" }: { src: string; label?: string }) => {
	const { colors } = useTheme();
	const url = usePrivateMediaUrl(src);
	const [open, setOpen] = useState(false);
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);

	return (
		<>
			<Pressable
				onPress={() => setOpen(true)}
				style={[styles.thumbWrap, { borderColor: colors.borderLight, backgroundColor: colors.inputBg }]}
			>
				{failed ? (
					<View style={styles.thumbFallback}>
						<Ionicons name="image-outline" size={22} color={colors.textSecondaryLight} />
					</View>
				) : url ? (
					<Image source={{ uri: url }} style={styles.thumb} onError={() => setFailed(true)} />
				) : (
					<View style={styles.thumbFallback}>
						<ActivityIndicator color={colors.textSecondaryLight} />
					</View>
				)}
				<View style={styles.thumbText}>
					<Text style={[styles.label, { color: colors.textPrimaryLight }]}>{label}</Text>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
						{failed ? "No se pudo cargar la imagen" : "Toca para ampliar"}
					</Text>
				</View>
				<Ionicons name="expand-outline" size={18} color={colors.textSecondaryLight} />
			</Pressable>

			<GatedModal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
				<View style={[styles.overlay, { backgroundColor: colors.scrim }]}>
					<Pressable style={styles.close} onPress={() => setOpen(false)} hitSlop={12}>
						<Ionicons name="close" size={28} color={colors.textOnPrimary} />
					</Pressable>
					{loading && !failed && <ActivityIndicator color={colors.textOnPrimary} style={styles.spinner} />}
					{!!url && (
						<Image
							source={{ uri: url }}
							style={styles.full}
							resizeMode="contain"
							onLoadEnd={() => setLoading(false)}
							onError={() => setFailed(true)}
						/>
					)}
				</View>
			</GatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	thumbWrap: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
	},
	thumb: { width: 56, height: 56, borderRadius: BorderRadius.sm },
	thumbFallback: { width: 56, height: 56, alignItems: "center", justifyContent: "center" },
	thumbText: { flex: 1 },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	hint: { fontSize: FontSize.sm },
	overlay: { flex: 1, alignItems: "center", justifyContent: "center" },
	close: { position: "absolute", top: 48, right: 20, zIndex: 2 },
	spinner: { position: "absolute" },
	full: { width: "100%", height: "86%" },
});
