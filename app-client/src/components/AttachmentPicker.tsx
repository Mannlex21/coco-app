import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { MAX_ATTACHMENTS, type CartAttachment } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { newRequestId } from "@coco/shared/utils/uuid";

interface Props {
	title: string;
	required: boolean;
	files: CartAttachment[];
	onChange: (files: CartAttachment[]) => void;
	/** Archivos ya elegidos en otros renglones del carrito, para no buscarlos otra vez. */
	reusable: CartAttachment[];
}

/** Archivos que pide un producto (receta, diseño, fotos a imprimir). Se suben al confirmar el pedido. */
export const AttachmentPicker = ({ title, required, files, onChange, reusable }: Props) => {
	const { colors } = useTheme();
	const room = MAX_ATTACHMENTS - files.length;
	const add = (picked: { uri: string; name: string }[]) =>
		onChange([...files, ...picked.map((f) => ({ ...f, id: newRequestId() }))].slice(0, MAX_ATTACHMENTS));

	const pickImages = async () => {
		const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsMultipleSelection: true, selectionLimit: room });
		if (!result.canceled) add(result.assets.map((a, i) => ({ uri: a.uri, name: a.fileName ?? `Imagen ${files.length + i + 1}` })));
	};
	const pickPdf = async () => {
		const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: true });
		if (!result.canceled) add(result.assets.map((a) => ({ uri: a.uri, name: a.name })));
	};

	const others = reusable.filter((r) => !files.some((f) => f.id === r.id));

	return (
		<View style={styles.box}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
				{title}
				<Text style={{ color: required && files.length === 0 ? colors.warning : colors.textSecondaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.regular }}>
					{required ? " · Obligatorio" : " · Opcional"}
				</Text>
			</Text>
			{files.map((f) => (
				<View key={f.id} style={[styles.file, { backgroundColor: colors.inputBg }]}>
					<Ionicons name="document-attach-outline" size={18} color={colors.textSecondaryLight} />
					<Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimaryLight, fontSize: FontSize.sm }}>
						{f.name}
					</Text>
					<TouchableOpacity onPress={() => onChange(files.filter((x) => x.id !== f.id))} hitSlop={10} accessibilityLabel={`Quitar ${f.name}`}>
						<Ionicons name="close-circle" size={20} color={colors.textSecondaryLight} />
					</TouchableOpacity>
				</View>
			))}
			{room > 0 && (
				<View style={styles.row}>
					{[
						{ label: "Imagen", icon: "image-outline" as const, onPress: pickImages },
						{ label: "PDF", icon: "document-outline" as const, onPress: pickPdf },
					].map((b) => (
						<TouchableOpacity key={b.label} onPress={b.onPress} style={[styles.button, { borderColor: colors.borderLight }]} accessibilityRole="button">
							<Ionicons name={b.icon} size={18} color={colors.textPrimaryLight} />
							<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{b.label}</Text>
						</TouchableOpacity>
					))}
				</View>
			)}
			{room > 0 &&
				others.map((r) => (
					<TouchableOpacity key={r.id} onPress={() => onChange([...files, r])} accessibilityRole="button">
						<Text numberOfLines={1} style={{ color: colors.clientBg, fontWeight: FontWeight.semibold, fontSize: FontSize.sm }}>
							+ Usar «{r.name}» de tu carrito
						</Text>
					</TouchableOpacity>
				))}
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
				PDF o imagen, máximo 5 MB cada uno. Solo lo ve el negocio y se borra 7 días después.
			</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	box: { gap: Spacing.sm },
	title: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	file: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.sm, borderRadius: BorderRadius.md },
	row: { flexDirection: "row", gap: Spacing.sm },
	button: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.xs, paddingVertical: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.md },
});
