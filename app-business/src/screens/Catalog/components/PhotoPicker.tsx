import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Abre la galería y devuelve la foto local (cuadrada), o null si se canceló. */
export const pickSquarePhoto = async () => {
	const result = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ["images"],
		allowsEditing: true,
		aspect: [1, 1],
		quality: 0.5,
	});
	return result.canceled ? null : result.assets[0].uri;
};

interface Props {
	/** Foto actual (URL o archivo local). Sin ella, el cuadro invita a subir una. */
	uri?: string;
	label?: string;
	disabled?: boolean;
	onPick: (uri: string) => void;
	onRemove?: () => void;
}

/** Cuadro pequeño para una foto opcional: tocar la elige o cambia; la «x» la quita. */
export const PhotoPicker = ({ uri, label, disabled, onPick, onRemove }: Props) => {
	const { colors } = useTheme();
	return (
		<View style={styles.wrap}>
			<TouchableOpacity
				style={[styles.box, { borderColor: colors.borderLight, backgroundColor: colors.inputBg }]}
				disabled={disabled}
				onPress={async () => {
					const picked = await pickSquarePhoto();
					if (picked) onPick(picked);
				}}
				accessibilityRole="button"
				accessibilityLabel={label ? `Foto de ${label}` : uri ? "Cambiar foto" : "Agregar foto"}
			>
				{uri ? (
					<Image source={{ uri }} style={styles.image} />
				) : (
					<Ionicons name="image-outline" size={24} color={colors.textSecondaryLight} />
				)}
			</TouchableOpacity>
			{!!uri && !!onRemove && (
				<TouchableOpacity style={[styles.remove, { backgroundColor: colors.surfaceLight }]} onPress={onRemove} disabled={disabled} hitSlop={8} accessibilityLabel="Quitar foto">
					<Ionicons name="close-circle" size={20} color={colors.error} />
				</TouchableOpacity>
			)}
			{!!label && (
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs, maxWidth: 72 }} numberOfLines={1}>
					{label}
				</Text>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { alignItems: "center", gap: Spacing.xs },
	box: { width: 72, height: 72, borderRadius: BorderRadius.md, borderWidth: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
	image: { width: "100%", height: "100%" },
	remove: { position: "absolute", top: -6, right: -6, borderRadius: 10 },
});
