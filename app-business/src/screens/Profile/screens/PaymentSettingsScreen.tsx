import { useEffect, useState } from "react";
import { View, Text, Platform } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useBusiness, useBusinessPaymentInfo } from "@coco/shared/hooks/supabase";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";

/** Apartado de las citas (costo si el cliente no asiste) y datos bancarios para transferirlo. */
export const PaymentSettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const business = useAppStore((s) => s.activeBusiness);
	const { updateBusiness } = useBusiness();
	const { info, loaded, save } = useBusinessPaymentInfo(business?.id);

	const [deposit, setDeposit] = useState(String(business?.depositAmount ?? 0));
	const [bank, setBank] = useState({ bankName: "", accountHolder: "", clabe: "", notes: "" });
	const [holdMinutes, setHoldMinutes] = useState(String(business?.depositHoldMinutes ?? 60));
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (info) {
			setBank({
				bankName: info.bankName,
				accountHolder: info.accountHolder,
				clabe: info.clabe,
				notes: info.notes,
			});
		}
	}, [info]);

	const handleSave = async () => {
		if (!business) return;
		const amount = Number(deposit);
		if (Number.isNaN(amount) || amount < 0) {
			return showDialog({ title: "Apartado", message: "Escribe un monto de 0 o más.", intent: "error" });
		}
		const hold = Number(holdMinutes);
		if (!Number.isInteger(hold) || hold < 15 || hold > 2880) {
			return showDialog({
				title: "Tiempo para pagar",
				message: "Escribe entre 15 y 2880 minutos (hasta 2 días).",
				intent: "error",
			});
		}
		const clabe = bank.clabe.replace(/\s/g, "");
		if (clabe && !/^\d{18}$/.test(clabe)) {
			return showDialog({ title: "CLABE", message: "La CLABE interbancaria tiene 18 dígitos.", intent: "error" });
		}
		if (amount > 0 && !clabe) {
			return showDialog({
				title: "Datos bancarios",
				message: "Para cobrar un apartado agrega tu CLABE, así el cliente sabe dónde transferir.",
				intent: "warning",
			});
		}
		setSaving(true);
		try {
			await updateBusiness(business.id, { deposit_amount: amount, deposit_hold_minutes: hold });
			await save({ ...bank, clabe });
			showDialog({ title: "Guardado", message: "Tus clientes verán estos datos al agendar.", intent: "success" });
		} catch (error: any) {
			showDialog({ title: "No se pudo guardar", message: error?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Apartado y cobros" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<KeyboardAwareScrollView
				contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm, paddingBottom: 20 }}
			>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					El apartado es el costo mínimo que se conserva si el cliente no asiste a su cita. Se
					paga por transferencia, aparte de la app, y tú confirmas cuando lo recibes. Usa 0 si
					no cobras apartado.
				</Text>
				<InputField
					label="Apartado por cita (MXN)"
					placeholder="0"
					value={deposit}
					keyboardType="numeric"
					onChangeText={setDeposit}
					editable={!saving}
					showLabel
				/>
				<InputField
					label="Tiempo para pagar el apartado (minutos)"
					placeholder="60"
					value={holdMinutes}
					keyboardType="number-pad"
					onChangeText={(v) => setHoldMinutes(v.replace(/\D/g, ""))}
					editable={!saving}
					showLabel
				/>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
					Si el cliente no paga el apartado en ese tiempo, la cita se cancela sola y el horario
					queda libre para otros clientes.
				</Text>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold, marginTop: Spacing.sm }}>
					Datos para la transferencia
				</Text>
				<InputField label="Banco" placeholder="Ej. BBVA" value={bank.bankName}
					onChangeText={(v) => setBank((b) => ({ ...b, bankName: v }))} editable={!saving && loaded} showLabel />
				<InputField label="Titular de la cuenta" placeholder="Nombre completo" value={bank.accountHolder}
					onChangeText={(v) => setBank((b) => ({ ...b, accountHolder: v }))} editable={!saving && loaded} showLabel />
				<InputField label="CLABE interbancaria (18 dígitos)" placeholder="000000000000000000" value={bank.clabe}
					keyboardType="number-pad" onChangeText={(v) => setBank((b) => ({ ...b, clabe: v }))}
					editable={!saving && loaded} showLabel />
				<InputField label="Indicaciones (opcional)" placeholder="Ej. Pon tu nombre como concepto" value={bank.notes}
					onChangeText={(v) => setBank((b) => ({ ...b, notes: v }))} editable={!saving && loaded} showLabel />
				<PrimaryButton
					title="Guardar"
					loading={saving}
					onPress={handleSave}
					marginBottom={Platform.OS === "ios" ? insets.bottom : 12}
				/>
			</KeyboardAwareScrollView>
		</View>
	);
};
