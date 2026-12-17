import { Linking, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { OrderItem } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useDialog } from "@coco/shared/providers";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/** Los archivos que el cliente adjuntó a un renglón. El enlace se firma al tocarlo (vida corta). */
export const ItemAttachments = ({ item }: { item: OrderItem }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	if (!item.attachmentPaths.length) return null;

	const open = async (path: string) => {
		const url = await new StorageRepository(supabase).resolvePrivateUrl(path);
		if (url) await Linking.openURL(url);
		else showDialog({ title: "No se pudo abrir", message: "Revisa tu conexión e inténtalo de nuevo.", intent: "error" });
	};

	return (
		<View style={styles.box}>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{item.attachmentLabel ?? "Archivo"}:</Text>
			{item.attachmentPaths.map((path, i) => (
				<TouchableOpacity key={path} onPress={() => open(path)} style={styles.link} accessibilityRole="button">
					<Ionicons name="document-attach-outline" size={16} color={colors.businessBg} />
					<Text style={{ color: colors.businessBg, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
						Ver archivo{item.attachmentPaths.length > 1 ? ` ${i + 1}` : ""}
						{item.attachmentUnits[i] ? ` · ${item.attachmentUnits[i].pages > 1 ? `${item.attachmentUnits[i].pages} pág × ` : "× "}${item.attachmentUnits[i].copies}` : ""}
					</Text>
				</TouchableOpacity>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	box: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: Spacing.sm },
	link: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: Spacing.xs },
});
