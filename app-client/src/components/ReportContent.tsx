import React, { useState } from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ChoiceSheet } from "@coco/shared/components/ChoiceSheet";
import { BottomNotice, useNotice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

const REASONS = [
	{ id: "adult", label: "Contenido para adultos u ofensivo" },
	{ id: "illegal", label: "Producto ilegal o peligroso" },
	{ id: "medicine", label: "Medicamento con receta" },
	{ id: "alcohol", label: "Alcohol o tabaco sin permiso" },
	{ id: "fraud", label: "Engaño o fraude" },
	{ id: "other", label: "Otro" },
];

/**
 * Hoja para reportar un producto (con `productId`) o el negocio completo. Sin `open` dibuja su propio enlace
 * «Reportar»; con `open` la abre quien la usa (la bandera junto a «Compartir»).
 */
export const ReportContent = ({ businessId, productId, open, onClose }: { businessId: string; productId?: string; open?: boolean; onClose?: () => void }) => {
	const supabase = useSupabaseContext();
	const notice = useNotice();
	const { colors } = useTheme();
	const [visible, setVisible] = useState(false);
	const title = productId ? "Reportar producto" : "Reportar negocio";

	const close = () => (onClose ? onClose() : setVisible(false));

	const send = async (choiceId: string, note: string) => {
		close();
		const label = REASONS.find((r) => r.id === choiceId)!.label;
		const { error } = await supabase.rpc("report_content", {
			p_business: businessId,
			p_product: productId,
			p_reason: note ? `${label}: ${note}` : label,
		});
		if (error) return notice.show("error", friendlyMessage(error.message, "No se pudo enviar el reporte."));
		notice.show("success", "Gracias. Revisaremos tu reporte.");
	};

	return (
		<>
			<BottomNotice notice={notice} />
			{open === undefined && (
				<TouchableOpacity style={styles.link} onPress={() => setVisible(true)} accessibilityRole="button" hitSlop={8}>
					<Ionicons name="flag-outline" size={16} color={colors.textSecondaryLight} />
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{title}</Text>
				</TouchableOpacity>
			)}
			<ChoiceSheet
				visible={open ?? visible}
				title={title}
				choices={REASONS}
				notePlaceholder="Cuéntanos qué viste"
				noteRequiredFor="other"
				confirmLabel="Reportar"
				onCancel={close}
				onConfirm={send}
			/>
		</>
	);
};

const styles = StyleSheet.create({
	link: { flexDirection: "row", alignItems: "center", alignSelf: "center", gap: Spacing.xs, paddingVertical: Spacing.sm },
});
