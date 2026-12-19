import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { useNotice } from "@coco/shared/components/StickyFooter";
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
	/** Agrega las zonas elegidas. Devuelve true si salió bien (la hoja se cierra) o el mensaje de por qué no. */
	onAdd: (keys: string[]) => Promise<true | string>;
	saving?: boolean;
	/** Zonas marcadas al abrir (p. ej. la de la dirección del usuario). */
	initial?: string[];
	/** Zonas que ya se tienen: salen marcadas al elegir su municipio (no se vuelven a agregar). */
	existing?: string[];
	/** Campos extra bajo el selector (p. ej. el costo de envío del negocio). Reciben las zonas marcadas. */
	renderExtra?: (picked: string[]) => React.ReactNode;
}

/**
 * Hoja inferior «Agregar zonas»: estado, municipio y zonas (una, varias o todas) en un solo paso. Se monta al abrir y se
 * desmonta al cerrar (AnimatedModal), así el selector arranca vacío cada vez.
 */
export const AddZonesSheet = ({ visible, onClose, onAdd, saving, initial, existing, renderExtra }: Props) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		<Sheet onClose={onClose} onAdd={onAdd} saving={saving} initial={initial} existing={existing} renderExtra={renderExtra} />
	</AnimatedModal>
);

const Sheet = ({ onClose, onAdd, saving, initial, existing, renderExtra }: Omit<Props, "visible">) => {
	const { colors } = useTheme();
	const [picked, setPicked] = useState<string[]>(initial ?? []);
	const notice = useNotice();
	// Lo ya agregado (p. ej. la zona sugerida) no cuenta como nuevo.
	const fresh = picked.filter((k) => !existing?.includes(k));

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
				<ZoneMultiPicker values={picked} onChange={setPicked} existing={existing} />
				{renderExtra?.(picked)}
			</ScrollView>
			<StickyFooter notice={notice} inset={0} style={{ backgroundColor: colors.surfaceLight }}>
				<PrimaryButton
					title={fresh.length > 1 ? `Agregar ${fresh.length} zonas` : "Agregar"}
					loading={saving}
					onPress={async () => {
						if (fresh.length === 0) return notice.show("error", "Elige al menos una zona nueva");
						const result = await onAdd(picked);
						if (result === true) onClose();
						else notice.show("error", result);
					}}
				/>
			</StickyFooter>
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
