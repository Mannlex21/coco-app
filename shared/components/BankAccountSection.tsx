import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusinessPaymentInfo } from "@coco/shared/hooks/supabase/useBusinessPaymentInfo";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Cuenta bancaria del negocio (o del repartidor, sin negocio) para recibir transferencias. */
export const BankAccountSection = ({ businessId }: { businessId?: string }) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const name = useBusinessStore((s) => s.businesses.find((b) => b.id === businessId)?.name);
	const insets = useWindowInsets();
	// En puntos y no en %: un porcentaje se mediría contra la propia hoja y dejaría un hueco transparente abajo.
	const maxSheetHeight = useWindowDimensions().height * 0.9;
	const userId = useAppStore((s) => s.user?.id);
	const { info, loaded, save } = useBusinessPaymentInfo(businessId ?? userId, businessId ? "business" : "driver");
	const [open, setOpen] = useState(false);
	const [bank, setBank] = useState({ bankName: "", accountHolder: "", clabe: "", notes: "" });
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const edit = () => {
		if (!info) return;
		setBank({ bankName: info.bankName, accountHolder: info.accountHolder, clabe: info.clabe, notes: info.notes });
		setError(null);
		setOpen(true);
	};

	const submit = async () => {
		if (!/^\d{18}$/.test(bank.clabe)) return setError("La CLABE tiene 18 dígitos");
		setSaving(true);
		try {
			await save(bank);
			setOpen(false);
		} catch (e: any) {
			setError(e?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
		} finally {
			setSaving(false);
		}
	};

	const muted = { color: colors.textSecondaryLight };
	const title = [styles.strong, { color: colors.textPrimaryLight }];

	return (
		<View style={styles.section}>
			<FormSection title="Cuenta para recibir transferencias" />
			{!!name && <Text style={muted}>{name}</Text>}
			<Pressable
				onPress={edit}
				disabled={!loaded}
				accessibilityRole="button"
				style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
			>
				<Ionicons name="business-outline" size={24} color={colors.textSecondaryLight} />
				<View style={styles.info}>
					<Text style={title}>
						{info?.clabe
							? `${info.bankName || "CLABE"} •••• ${info.clabe.slice(-4)}`
							: "Sin cuenta registrada"}
					</Text>
					<Text style={muted}>
						{info?.clabe
							? info.accountHolder
							: businessId
								? "Agrégala para cobrar apartados y recibir depósitos de Coco."
								: "Agrégala para que Coco te deposite."}
					</Text>
				</View>
				<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
			</Pressable>

			<AnimatedModal visible={open} onRequestClose={() => !saving && setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight }]}>
					<ScrollView
						style={styles.scroll}
						contentContainerStyle={styles.form}
						keyboardShouldPersistTaps="handled"
					>
						<FormSection title="Cuenta bancaria" />
						<InputField
							label="Banco"
							placeholder="Ej. BBVA"
							value={bank.bankName}
							maxLength={60}
							onChangeText={(v) => setBank((b) => ({ ...b, bankName: v }))}
							editable={!saving}
							showLabel
							{...keys.next(0)}
						/>
						<InputField
							label="Titular de la cuenta"
							placeholder="Nombre completo"
							value={bank.accountHolder}
							maxLength={100}
							onChangeText={(v) => setBank((b) => ({ ...b, accountHolder: v }))}
							editable={!saving}
							showLabel
							{...keys.next(1)}
						/>
						<InputField
							label="CLABE interbancaria (18 dígitos)"
							placeholder="000000000000000000"
							value={bank.clabe}
							keyboardType="number-pad"
							maxLength={18}
							error={error}
							onChangeText={(v) => {
								setBank((b) => ({ ...b, clabe: v.replace(/\D/g, "") }));
								setError(null);
							}}
							editable={!saving}
							showLabel
							{...(businessId ? keys.next(2) : keys.last(2, submit, saving))}
						/>
						{!!businessId && (
							<InputField
								label="Indicaciones (opcional)"
								placeholder="Ej. Pon tu nombre como concepto"
								value={bank.notes}
								maxLength={200}
								onChangeText={(v) => setBank((b) => ({ ...b, notes: v }))}
								editable={!saving}
								showLabel
								{...keys.last(3, submit, saving)}
							/>
						)}
					</ScrollView>
					<View style={[styles.footer, { paddingBottom: insets.bottom + Spacing.md }]}>
						<PrimaryButton title="Guardar" loading={saving} onPress={submit} />
					</View>
				</View>
			</AnimatedModal>
		</View>
	);
};

const styles = StyleSheet.create({
	section: { gap: Spacing.sm },
	strong: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	card: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
	info: { flex: 1 },
	sheet: { borderTopLeftRadius: BorderRadius.lg, borderTopRightRadius: BorderRadius.lg },
	scroll: { flexShrink: 1 },
	form: { padding: Spacing.md, gap: Spacing.sm },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
});
