import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useDialog } from "@coco/shared/providers";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	label: string;
	/** Foto actual (URL o archivo local). */
	uri?: string;
	disabled?: boolean;
	onPick: (uri: string) => void;
	onRemove: () => void;
}

/** Foto principal de un artículo del catálogo: cuadro grande para subirla, con «Cambiar» y «Eliminar» sobre ella. */
export const ImageField = ({ label, uri, disabled, onPick, onRemove }: Props) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();

	const select = async () => {
		const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") {
			showDialog({ title: "Permiso denegado", message: "Necesitamos permiso para acceder a tus fotos.", type: "info" });
			return;
		}
		const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
		if (!result.canceled) onPick(result.assets[0].uri);
	};

	const dim = disabled && { opacity: 0.5 };
	return (
		<>
			<Text style={[styles.label, { color: colors.textSecondaryLight }]}>{label}</Text>
			<View style={styles.wrap}>
				<TouchableOpacity
					style={[styles.box, { borderColor: colors.borderLight, backgroundColor: colors.inputBg }, dim]}
					onPress={select}
					disabled={disabled}
				>
					{uri ? (
						<Image source={{ uri }} style={styles.image} resizeMode="cover" />
					) : (
						<View style={styles.placeholder}>
							<View style={styles.plus}>
								<View style={[styles.plusV, { backgroundColor: colors.textSecondaryLight }]} />
								<View style={[styles.plusH, { backgroundColor: colors.textSecondaryLight }]} />
							</View>
							<Text style={[styles.placeholderText, { color: colors.textSecondaryLight }]}>Subir imagen</Text>
						</View>
					)}
				</TouchableOpacity>
				{!!uri && (
					<View style={styles.actions}>
						<TouchableOpacity
							style={[styles.action, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }, dim]}
							onPress={select}
							disabled={disabled}
						>
							<Text style={[styles.actionText, { color: colors.textPrimaryLight }]}>Cambiar</Text>
						</TouchableOpacity>
						<TouchableOpacity
							style={[styles.action, { backgroundColor: colors.errorLight, borderColor: colors.borderStrong }, dim]}
							onPress={onRemove}
							disabled={disabled}
						>
							<Text style={[styles.actionText, { color: colors.error }]}>Eliminar</Text>
						</TouchableOpacity>
					</View>
				)}
			</View>
		</>
	);
};

const styles = StyleSheet.create({
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginHorizontal: 5, marginTop: 10, marginBottom: 8 },
	wrap: { width: "100%" },
	box: { width: "100%", height: 120, borderRadius: BorderRadius.md, borderWidth: 1.5, borderStyle: "dashed", justifyContent: "center", alignItems: "center", overflow: "hidden" },
	image: { width: "100%", height: "100%" },
	placeholder: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
	placeholderText: { fontSize: FontSize.sm, fontWeight: FontWeight.medium, marginLeft: Spacing.sm },
	plus: { width: 16, height: 16, justifyContent: "center", alignItems: "center" },
	plusV: { width: 2, height: 14, borderRadius: 1, position: "absolute" },
	plusH: { width: 14, height: 2, borderRadius: 1, position: "absolute" },
	actions: { flexDirection: "row", position: "absolute", top: 12, right: 8, gap: 6 },
	action: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
	actionText: { fontSize: 12, fontWeight: "600" },
});
