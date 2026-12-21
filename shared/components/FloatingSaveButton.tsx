import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { useKeyboardHeight } from "@coco/shared/hooks/useKeyboardHeight";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StickyFooter, type Notice } from "@coco/shared/components/StickyFooter";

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
	/** Aviso flotante del formulario (§7.5). */
	notice?: Notice;
}

/**
 * Botón de guardar fijo al fondo de una pantalla sin pestañas, centrado y con el mismo ancho
 * máximo y separación del borde que la barra flotante de pestañas. El contenido pasa por debajo.
 */
export const FloatingSaveButton = ({ title, onPress, loading, disabled, notice }: Props) => {
	const insets = useSafeAreaInsets();
	const { colors } = useTheme();
	// Con el teclado abierto la barra sube sobre él (el margen de abajo queda debajo del teclado).
	const keyboard = useKeyboardHeight();
	const lift = Platform.OS === "android" ? Math.max(0, keyboard - insets.bottom) : 0;
	// Fondo propio: el contenido que pasa por debajo no se mezcla con el botón.
	const bar = [styles.bar, { paddingBottom: insets.bottom + 8, backgroundColor: colors.backgroundLight, borderTopColor: colors.borderLight }];
	const button = (
		<View style={styles.row}>
			<PrimaryButton title={title} onPress={onPress} loading={loading} disabled={disabled} />
		</View>
	);
	return (
		<View style={[styles.wrap, { bottom: lift }]} pointerEvents="box-none">
			{notice ? (
				<StickyFooter notice={notice} lifted={false} style={bar}>
					{button}
				</StickyFooter>
			) : (
				<View style={[bar, styles.full]}>{button}</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { position: "absolute", left: 0, right: 0, bottom: 0 },
	full: { alignSelf: "stretch" },
	bar: { alignItems: "center", paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
	row: { width: "100%", maxWidth: 640, paddingHorizontal: 16 },
});
