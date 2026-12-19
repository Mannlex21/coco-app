import { StyleSheet, View } from "react-native";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { StickyFooter, type Notice } from "@coco/shared/components/StickyFooter";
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
	/** Aviso flotante sobre los botones (§7.5). La hoja debe ser de `surfaceLight`. */
	notice?: Notice;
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
	notice,
}: Props) => {
	const { colors } = useTheme();
	const row = (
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
	return notice ? (
		<StickyFooter notice={notice} inset={0} style={{ backgroundColor: colors.surfaceLight }}>
			{row}
		</StickyFooter>
	) : (
		row
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", gap: Spacing.sm },
	half: { flex: 1 },
	// Menos relleno a los lados para que quepan textos largos («Avisar al negocio») sin partirse.
	tight: { paddingHorizontal: 8 },
});
