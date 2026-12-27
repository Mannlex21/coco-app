import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { useNotice } from "@coco/shared/components/StickyFooter";
import React, { useEffect, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { FarZonesNotice, type FarFrom } from "@coco/shared/components/FarZonesNotice";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { ZoneMultiPicker } from "@coco/shared/components/ZonePicker";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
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
	/** Desde dónde medir para avisar de las zonas lejanas. Sin él no hay aviso (admin). */
	farFrom?: FarFrom;
	/** Campos extra bajo el selector (p. ej. el costo de envío del negocio). Reciben las zonas marcadas. */
	renderExtra?: (picked: string[]) => React.ReactNode;
}

/**
 * Hoja inferior «Agregar zonas»: estado, municipio y zonas (una, varias o todas) en un solo paso. Se monta al abrir y se
 * desmonta al cerrar (AnimatedModal), así el selector arranca vacío cada vez.
 * En tablet y web no es una hoja sino una página: la pantalla la devuelve en su lugar mientras está abierta.
 */
export const AddZonesSheet = ({ visible, ...props }: Props) => {
	const tablet = useIsTablet();
	if (tablet) return visible ? <Sheet {...props} page /> : null;
	return (
		<AnimatedModal visible={visible} onRequestClose={props.onClose} variant="sheet">
			<Sheet {...props} />
		</AnimatedModal>
	);
};

const Sheet = ({ onClose, onAdd, saving, initial, existing, farFrom, renderExtra, page }: Omit<Props, "visible"> & { page?: boolean }) => {
	const { colors } = useTheme();
	const [picked, setPicked] = useState<string[]>(initial ?? []);
	const notice = useNotice();
	// Lo ya agregado (p. ej. la zona sugerida) no cuenta como nuevo.
	const fresh = picked.filter((k) => !existing?.includes(k));

	// El botón «atrás» de la tablet cierra la página, no la pantalla.
	useEffect(() => {
		if (!page) return;
		const sub = BackHandler.addEventListener("hardwareBackPress", () => {
			onClose();
			return true;
		});
		return () => sub.remove();
	}, [page, onClose]);

	const fields = (
		<>
			<ZoneMultiPicker values={picked} onChange={setPicked} existing={existing} />
			{farFrom && <FarZonesNotice from={farFrom} picked={fresh} />}
			{renderExtra?.(picked)}
		</>
	);
	const button = (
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
	);

	if (page) {
		return (
			<View style={[styles.page, { backgroundColor: colors.backgroundLight }]}>
				<ScreenHeader step title="Agregar zonas" onBack={onClose} fontSizeTitle={FontSize.xl} />
				<ScrollView style={styles.page} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
					{fields}
				</ScrollView>
				<StickyFooter notice={notice} bar>
					{button}
				</StickyFooter>
			</View>
		);
	}

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<View style={styles.header}>
				<FormSection title="Agregar zonas" style={styles.headerTitle} />
				<TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Cerrar">
					<Ionicons name="close" size={24} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			</View>
			{/* Con el teclado abierto la hoja se encoge y esto se desplaza; el botón sigue visible. */}
			<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				{fields}
			</ScrollView>
			<StickyFooter notice={notice} inset={0} style={{ backgroundColor: colors.surfaceLight }}>
				{button}
			</StickyFooter>
		</View>
	);
};

const styles = StyleSheet.create({
	page: { flex: 1 },
	pageContent: { padding: Spacing.md, gap: Spacing.xs },
	sheet: { padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, flexShrink: 1 },
	header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
	headerTitle: { flex: 1 },
	body: { flexShrink: 1 },
	bodyContent: { gap: Spacing.xs, paddingBottom: Spacing.sm },
});
