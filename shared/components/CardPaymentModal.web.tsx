// Web: `react-native-webview` no existe y el formulario de Mercado Pago aún no está adaptado.
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { CardForm } from "./cardForm";

export type { CardForm };

interface FormProps {
	form: CardForm;
	onSubmit: (data: any) => Promise<void>;
	onClose: () => void;
	onBack?: () => void;
}

export const CardPaymentForm = ({ form, onClose, onBack }: FormProps) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<View style={styles.header}>
				{onBack && (
					<Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Regresar">
						<Ionicons name="arrow-back" size={24} color={colors.textPrimaryLight} />
					</Pressable>
				)}
				<FormSection title={form.title} style={styles.title} />
				<Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
					<Ionicons name="close" size={24} color={colors.textPrimaryLight} />
				</Pressable>
			</View>
			<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
				El pago con tarjeta todavía no está disponible en la web. Usa la app del teléfono.
			</Text>
		</View>
	);
};

export const CardPaymentModal = ({
	form,
	onClose,
	onSubmit,
}: {
	form: CardForm | null;
	onClose: () => void;
	onSubmit: (data: any) => Promise<void>;
}) => (
	<AnimatedModal visible={!!form} onRequestClose={onClose} variant="sheet">
		{form && <CardPaymentForm form={form} onClose={onClose} onSubmit={onSubmit} />}
	</AnimatedModal>
);

const styles = StyleSheet.create({
	sheet: { borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.md },
	header: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	title: { flex: 1 },
	text: { fontSize: FontSize.sm, paddingBottom: Spacing.lg },
});
