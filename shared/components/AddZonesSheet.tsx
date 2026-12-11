import React, { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { Text } from "@coco/shared/components/Typography";
import { ZoneMultiPicker } from "@coco/shared/components/ZonePicker";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	visible: boolean;
	onClose: () => void;
	/** Agrega las zonas elegidas. Devuelve true si salió bien (la hoja se cierra) o false para dejarla abierta. */
	onAdd: (keys: string[]) => Promise<boolean>;
	saving?: boolean;
	/** Zonas marcadas al abrir (p. ej. la de la dirección del usuario). */
	initial?: string[];
	/** Campos extra bajo el selector (p. ej. el costo de envío del negocio). Reciben las zonas marcadas. */
	renderExtra?: (picked: string[]) => React.ReactNode;
}

/**
 * Hoja inferior «Agregar zonas»: estado, municipio y zonas (una, varias o todas) en un solo paso. Se monta al abrir y se
 * desmonta al cerrar (AnimatedModal), así el selector arranca vacío cada vez.
 */
export const AddZonesSheet = ({ visible, onClose, onAdd, saving, initial, renderExtra }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		<Sheet onClose={onClose} onAdd={onAdd} saving={saving} initial={initial} renderExtra={renderExtra} />
	</AnimatedModal>
);

const Sheet = ({ onClose, onAdd, saving, initial, renderExtra }: Omit<Props, "visible">) => {
	const { colors } = useTheme();
	const [picked, setPicked] = useState<string[]>(initial ?? []);

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<View style={styles.header}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Agregar zonas</Text>
				<TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Cerrar">
					<Ionicons name="close" size={24} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			</View>
			{/* Con el teclado abierto la hoja se encoge y esto se desplaza; el botón sigue visible. */}
			<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				<ZoneMultiPicker values={picked} onChange={setPicked} />
				{renderExtra?.(picked)}
			</ScrollView>
			<PrimaryButton
				title={picked.length > 1 ? `Agregar ${picked.length} zonas` : "Agregar"}
				loading={saving}
				disabled={picked.length === 0}
				onPress={async () => {
					if (await onAdd(picked)) onClose();
				}}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, flexShrink: 1 },
	header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	body: { flexShrink: 1 },
	bodyContent: { gap: Spacing.xs, paddingBottom: Spacing.sm },
});
