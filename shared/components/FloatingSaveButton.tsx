import React from "react";
import { StyleSheet, View } from "react-native";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Ancho máximo de un botón de guardar (el de la barra de pestañas): en tablet no se estira de lado a lado. */
export const SAVE_BUTTON_MAX_WIDTH = 640;

/** Estilo para un botón de guardar dentro de una barra inferior de ancho completo: centrado y con ancho máximo. */
export const saveBarButtonStyle = { alignSelf: "center", width: "100%", maxWidth: SAVE_BUTTON_MAX_WIDTH } as const;

/** Alto del botón (48) más el aire de arriba: lo que el contenido debe reservar para no quedar tapado. */
const SAVE_BUTTON_CLEARANCE = 48 + 24;

/** Relleno inferior para el contenido de una pantalla con <FloatingSaveButton />. */
export const useSaveButtonClearance = () => SAVE_BUTTON_CLEARANCE + useTabBarBottom();

interface Props {
	title: string;
	onPress: () => void;
	loading?: boolean;
	disabled?: boolean;
}

/**
 * Botón de guardar fijo al fondo de una pantalla sin pestañas, centrado y con el mismo ancho
 * máximo y separación del borde que la barra flotante de pestañas. El contenido pasa por debajo.
 */
export const FloatingSaveButton = ({ title, onPress, loading, disabled }: Props) => {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	return (
		// Fondo propio: el contenido que pasa por debajo no se mezcla con el botón.
		<View
			style={[styles.wrap, { paddingBottom: insets.bottom + 8, backgroundColor: colors.backgroundLight, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight }]}
		>
			<View style={styles.row}>
				<PrimaryButton title={title} onPress={onPress} loading={loading} disabled={disabled} />
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingTop: 8 },
	row: { width: "100%", maxWidth: 640, paddingHorizontal: 16 },
});
