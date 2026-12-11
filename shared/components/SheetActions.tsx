import { StyleSheet, View } from "react-native";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	/** Texto del botón de salida (Cerrar, Cancelar, Volver). */
	cancelTitle?: string;
	onCancel: () => void;
	confirmTitle: string;
	onConfirm: () => void;
	loading?: boolean;
	disabled?: boolean;
	/** Acción destructiva (cancelar un pedido): el botón principal va en rojo. */
	danger?: boolean;
}

/** Botones al pie de un modal que sube desde abajo: salida y acción, en la misma línea, mitad y mitad. */
export const SheetActions = ({
	cancelTitle = "Cancelar",
	onCancel,
	confirmTitle,
	onConfirm,
	loading,
	disabled,
	danger,
}: Props) => {
	const { colors } = useTheme();
	return (
		<View style={styles.row}>
			<SecondaryButton title={cancelTitle} onPress={onCancel} disabled={loading} style={styles.half} />
			<View style={styles.half}>
				<PrimaryButton
					title={confirmTitle}
					onPress={onConfirm}
					loading={loading}
					disabled={disabled}
					style={danger ? { ...styles.tight, backgroundColor: colors.error } : styles.tight}
				/>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.sm },
	half: { flex: 1 },
	// Menos relleno a los lados para que quepan textos largos («Avisar al negocio») sin partirse.
	tight: { paddingHorizontal: 8 },
});
