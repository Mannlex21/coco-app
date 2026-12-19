import { InputField } from "@coco/shared/components/InputField";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { attachmentUnits, MAX_ATTACHMENTS, MAX_COUNTED_ATTACHMENTS, type CartAttachment } from "@coco/shared/hooks/useAppStore";
import type { AttachmentCount } from "@coco/shared/core/entities/Product";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { newRequestId } from "@coco/shared/utils/uuid";
import { inspectPdf } from "@/utils/pdfInfo";

interface Props {
	title: string;
	required: boolean;
	/** 'file' y 'page' piden copias por archivo, y la cantidad sale de ellas. */
	countBy: AttachmentCount;
	files: CartAttachment[];
	onChange: (files: CartAttachment[]) => void;
	/** Archivos ya elegidos en otros renglones del carrito, para no buscarlos otra vez. */
	reusable: CartAttachment[];
}

/** Archivos que pide un producto (receta, diseño, fotos a imprimir). Se suben al confirmar el pedido. */
export const AttachmentPicker = ({ title, required, countBy, files, onChange, reusable }: Props) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const counts = countBy !== "manual";
	const limit = counts ? MAX_COUNTED_ATTACHMENTS : MAX_ATTACHMENTS;
	const room = limit - files.length;
	const [reading, setReading] = useState(false);
	const add = (picked: Omit<CartAttachment, "id">[]) =>
		onChange([...files, ...picked.map((f) => ({ ...f, id: newRequestId(), copies: 1 }))].slice(0, limit));
	const patch = (id: string, change: Partial<CartAttachment>) => onChange(files.map((f) => (f.id === id ? { ...f, ...change } : f)));

	const pickImages = async () => {
		const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsMultipleSelection: true, selectionLimit: room });
		if (!result.canceled) add(result.assets.map((a, i) => ({ uri: a.uri, name: a.fileName ?? `Imagen ${files.length + i + 1}`, pages: 1 })));
	};
	const pickPdf = async () => {
		const result = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true, multiple: true });
		if (result.canceled) return;
		setReading(true);
		const read = await Promise.all(result.assets.map(async (a) => ({ uri: a.uri, name: a.name, pdf: true, ...(await inspectPdf(a.uri)) })));
		setReading(false);
		const locked = read.filter((f) => f.protected);
		if (locked.length) {
			showDialog({
				title: "PDF protegido",
				message: `${locked.map((f) => f.name).join(", ")}: tiene contraseña o restricciones y el negocio no podría imprimirlo. Guárdalo sin protección e inténtalo de nuevo.`,
				intent: "error",
			});
		}
		add(read.filter((f) => !f.protected).map(({ protected: _, ...f }) => f));
	};

	const others = reusable.filter((r) => !files.some((f) => f.id === r.id || f.name === r.name));

	return (
		<View style={styles.box}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
				{title}
				<Text style={{ color: required && files.length === 0 ? colors.warning : colors.textSecondaryLight, fontSize: FontSize.sm, fontWeight: FontWeight.regular }}>
					{required ? " · Obligatorio" : " · Opcional"}
				</Text>
			</Text>
			{room > 0 && !reading && (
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
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
				PDF o imagen, máximo 5 MB cada uno y {limit} archivos. Solo lo ve el negocio y se borra 7 días después.
			</Text>
			{files.map((f) => (
				<View key={f.id} style={[styles.file, { backgroundColor: colors.inputBg }]}>
					<View style={styles.fileTop}>
						<Ionicons name="document-attach-outline" size={18} color={colors.textSecondaryLight} />
						<Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimaryLight, fontSize: FontSize.sm }}>
							{f.name}
						</Text>
						<TouchableOpacity onPress={() => onChange(files.filter((x) => x.id !== f.id))} hitSlop={10} accessibilityLabel={`Quitar ${f.name}`}>
							<Ionicons name="close-circle" size={20} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					</View>
					{counts && (
						<View style={styles.fileTop}>
							{countBy === "page" &&
								(f.pdf && !f.pages ? (
									<InputField
										onEndEditing={(e) => patch(f.id, { pages: Number(e.nativeEvent.text.replace(/\D/g, "")) || undefined })}
										placeholder="¿Cuántas páginas?"
										keyboardType="number-pad"
										maxLength={3}
										accessibilityLabel={`Páginas de ${f.name}`}
										flush
										height={34}
										boxStyle={[styles.pages, { borderColor: colors.warning }]}
									/>
								) : (
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
										{f.pages ?? 1} {(f.pages ?? 1) === 1 ? "página" : "páginas"}
									</Text>
								))}
							<View style={styles.copies}>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>Copias</Text>
								<TouchableOpacity onPress={() => patch(f.id, { copies: Math.max(1, (f.copies ?? 1) - 1) })} hitSlop={8} accessibilityLabel={`Una copia menos de ${f.name}`}>
									<Ionicons name="remove-circle-outline" size={26} color={colors.textPrimaryLight} />
								</TouchableOpacity>
								<Text style={[styles.count, { color: colors.textPrimaryLight }]}>{f.copies ?? 1}</Text>
								<TouchableOpacity onPress={() => patch(f.id, { copies: Math.min(999, (f.copies ?? 1) + 1) })} hitSlop={8} accessibilityLabel={`Una copia más de ${f.name}`}>
									<Ionicons name="add-circle-outline" size={26} color={colors.textPrimaryLight} />
								</TouchableOpacity>
							</View>
						</View>
					)}
				</View>
			))}
			{room > 0 &&
				others.map((r) => (
					<TouchableOpacity
						key={r.id}
						onPress={() => onChange([...files, { ...r, copies: 1, pages: r.pages ?? (r.pdf ? undefined : 1) }])}
						style={[styles.file, styles.fileTop, styles.other, { borderColor: colors.borderLight }]}
						accessibilityRole="button"
						accessibilityLabel={`Usar ${r.name}, de tu carrito`}
					>
						<Ionicons name="document-attach-outline" size={18} color={colors.textSecondaryLight} />
						<Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimaryLight, fontSize: FontSize.sm }}>
							{r.name}
						</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>En tu carrito</Text>
						<Ionicons name="add-circle-outline" size={22} color={colors.textPrimaryLight} />
					</TouchableOpacity>
				))}
			{counts && files.length > 0 && (
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
					Total: {attachmentUnits(files, countBy)} {countBy === "page" ? "hoja" : "pieza"}
					{attachmentUnits(files, countBy) === 1 ? "" : "s"}
				</Text>
			)}
			{reading && <ActivityIndicator color={colors.clientBg} />}
		</View>
	);
};

const styles = StyleSheet.create({
	box: { gap: Spacing.sm },
	title: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	file: { gap: Spacing.sm, padding: Spacing.sm, borderRadius: BorderRadius.md },
	fileTop: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	other: { borderWidth: 1, borderStyle: "dashed" },
	pages: { minWidth: 150, borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs },
	copies: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: Spacing.sm },
	count: { minWidth: 28, textAlign: "center", fontWeight: FontWeight.bold },
	row: { flexDirection: "row", gap: Spacing.sm },
	button: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: Spacing.xs, paddingVertical: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.md },
});
