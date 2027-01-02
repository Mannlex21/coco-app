// Opciones de un formulario a la vista: cada una con su nombre, qué hace y su valor. Se editan en una hoja.
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface Setting {
	key: string;
	label: string;
	hint?: string;
	/** Valor actual en pocas palabras. */
	value?: string;
	/** El valor lo puso el negocio (no es el de fábrica): se resalta. */
	set?: boolean;
	onPress?: () => void;
	/** Sí / no: se cambia en la misma fila, sin hoja. */
	toggle?: { value: boolean; onChange: (value: boolean) => void };
	/** La fila de la sección que se está viendo al lado (tablet). */
	active?: boolean;
}

export const SettingList = ({ title, items, disabled }: { title?: string; items: Setting[]; disabled?: boolean }) => {
	const { colors } = useTheme();
	if (!items.length) return null;
	return (
		<View style={styles.block}>
			{!!title && <FormSection title={title} />}
			<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
				{items.map((item, i) => {
					const style = [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight }, item.active && { backgroundColor: colors.inputBg }];
					const text = (
						<View style={styles.flex}>
							<Text style={[styles.label, { color: colors.textPrimaryLight }]}>{item.label}</Text>
							{!!item.hint && <Text style={[styles.hint, { color: colors.textSecondaryLight }]}>{item.hint}</Text>}
						</View>
					);
					// La fila con interruptor no es un botón: lo que se toca es el interruptor.
					if (!item.onPress) {
						return (
							<View key={item.key} style={style}>
								{text}
								{item.toggle && <AppSwitch value={item.toggle.value} onValueChange={item.toggle.onChange} disabled={disabled} />}
								{!!item.value && <Text numberOfLines={1} style={[styles.value, { color: colors.textSecondaryLight }]}>{item.value}</Text>}
							</View>
						);
					}
					return (
						<TouchableOpacity key={item.key} style={style} onPress={item.onPress} disabled={disabled} activeOpacity={0.6} accessibilityRole="button">
							{text}
							{!!item.value && (
								<Text numberOfLines={1} style={[styles.value, { color: item.set ? colors.textPrimaryLight : colors.textSecondaryLight }, item.set && { fontWeight: FontWeight.semibold }]}>
									{item.value}
								</Text>
							)}
							<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					);
				})}
			</View>
		</View>
	);
};

interface SheetProps {
	visible: boolean;
	title: string;
	hint?: string;
	onClose: () => void;
	/** Deja la opción como de fábrica; solo se ofrece si tiene algo. */
	onRemove?: () => void;
	children: React.ReactNode;
}

export const SettingSheet = ({ visible, title, hint, onClose, onRemove, children }: SheetProps) => {
	const { colors } = useTheme();
	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<FormSection title={title} subtitle={hint} />
				<ScrollView style={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
					{children}
				</ScrollView>
				{onRemove ? (
					<SheetActions cancelTitle="Quitar" onCancel={() => { onRemove(); onClose(); }} confirmTitle="Listo" onConfirm={onClose} />
				) : (
					<PrimaryButton title="Listo" onPress={onClose} />
				)}
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	block: { marginTop: Spacing.sm },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, overflow: "hidden", marginTop: Spacing.xs },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, minHeight: 52 },
	flex: { flex: 1, gap: 2 },
	label: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	hint: { fontSize: FontSize.xs },
	value: { fontSize: FontSize.sm, maxWidth: "45%" },
	sheet: { flexShrink: 1, padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	body: { flexGrow: 0, flexShrink: 1 },
});
