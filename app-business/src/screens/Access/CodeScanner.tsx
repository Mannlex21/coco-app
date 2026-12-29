import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Saca el código de lo que trae el QR; null si es otro QR. */
	parse: (data: string) => string | null;
	onCode: (code: string) => void;
	hint: string;
}

/** Lee un QR de Coco. La cámara solo se abre (y pide permiso) al tocar el botón. */
export const CodeScanner = ({ parse, onCode, hint }: Props) => {
	const { colors } = useTheme();
	const [permission, requestPermission] = useCameraPermissions();
	const [open, setOpen] = useState(false);
	const [denied, setDenied] = useState(false);

	const start = async () => {
		const granted = permission?.granted || (await requestPermission()).granted;
		setDenied(!granted);
		setOpen(granted);
	};

	return (
		<View style={styles.wrap}>
			{open ? (
				<>
					<CameraView
						style={styles.camera}
						barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
						onBarcodeScanned={({ data }) => {
							const code = parse(data);
							if (!code) return;
							setOpen(false);
							onCode(code);
						}}
					/>
					<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>{hint}</Text>
					<SecondaryButton title="Cerrar cámara" onPress={() => setOpen(false)} />
				</>
			) : (
				<SecondaryButton title="Escanear el QR" onPress={start} />
			)}
			{denied && (
				<Text style={[styles.hint, { color: colors.warning }]}>Sin permiso de cámara: actívalo en los ajustes del teléfono o escribe el código.</Text>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { gap: Spacing.sm },
	camera: { height: 300, borderRadius: BorderRadius.lg, overflow: "hidden" },
	hint: { fontSize: FontSize.sm, textAlign: "center" },
});
