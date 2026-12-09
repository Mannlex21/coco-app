import { useEffect, useState } from "react";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import {
	View,
	Platform,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog } from "@coco/shared/providers/DialogContext";
import {
	serviceCommission,
	useBusiness,
	useBusinessPaymentInfo,
	usePlatformSettings,
} from "@coco/shared/hooks/supabase";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { InputField, PrimaryButton, ScreenHeader, ToggleField } from "@coco/shared/components";
import { countOf } from "@coco/shared/utils/plural";

const LEDGER_LABEL: Record<string, string> = {
	platform_fee: "Cuota por pedido",
	free_shipping_credit: "Envío gratis patrocinado por Coco",
	payment: "Pago registrado",
	charge: "Cargo",
	adjustment: "Ajuste",
};

/** Apartado de las citas (costo si el cliente no asiste) y datos bancarios para transferirlo. */
export const PaymentSettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const business = useAppStore((s) => s.activeBusiness);
	const { updateBusiness } = useBusiness();
	const { info, loaded, save } = useBusinessPaymentInfo(business?.id);
	const settings = usePlatformSettings("service_");
	const supabase = useSupabaseContext();
	const fees = usePlatformSettings("fee_");
	// Saldo con la plataforma (+ debes · - a tu favor) y sus movimientos, siempre frescos.
	const [debt, setDebt] = useState<number | null>(null);
	const [ledger, setLedger] = useState<
		{ id: string; kind: string; amount: number; note: string | null; created_at: string }[]
	>([]);
	useEffect(() => {
		if (!business) return;
		supabase
			.from("businesses")
			.select("weeklyDebt")
			.eq("id", business.id)
			.maybeSingle()
			.then(({ data }) => setDebt(Number(data?.weeklyDebt ?? 0)));
		supabase
			.from("business_ledger")
			.select("id, kind, amount, note, created_at")
			.eq("business_id", business.id)
			.order("created_at", { ascending: false })
			.limit(15)
			.then(({ data }) => setLedger((data ?? []).map((r) => ({ ...r, amount: Number(r.amount) }))));
	}, [supabase, business]);

	const [deposit, setDeposit] = useState(String(business?.depositAmount ?? 0));
	const [bank, setBank] = useState({ bankName: "", accountHolder: "", clabe: "", notes: "" });
	const [holdMinutes, setHoldMinutes] = useState(String(business?.depositHoldMinutes ?? 60));
	const [refundDays, setRefundDays] = useState(String(business?.depositRefundDays ?? 1));
	const [required, setRequired] = useState(business?.depositRequired ?? true);
	const [saving, setSaving] = useState(false);
	// Errores de validación, cada uno bajo su campo (los fallos del servidor sí van en diálogo).
	const [errors, setErrors] = useState<Partial<Record<"deposit" | "hold" | "refund" | "clabe" | "bank", string>>>({});
	const clearError = (key: keyof typeof errors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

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
		// Sin apartado el monto no aplica: se guarda en 0 y las inasistencias se reportan a la plataforma.
		const amount = required ? Number(deposit) : 0;
		const refund = Number(refundDays);
		const hold = Number(holdMinutes);
		const clabe = bank.clabe.replace(/\s/g, "");
		const minDeposit = settings?.service_min_deposit ?? 0;
		const found: typeof errors = {};
		if (required) {
			if (deposit.trim() === "" || Number.isNaN(amount) || amount <= 0) found.deposit = "Escribe el monto del apartado (mayor a 0).";
			else if (amount < minDeposit) found.deposit = `El apartado debe ser de al menos $${minDeposit.toFixed(0)} para recibir citas.`;
			if (!Number.isInteger(hold) || hold < 15 || hold > 2880) found.hold = "Escribe entre 15 y 2880 minutos (hasta 2 días).";
			if (!Number.isInteger(refund) || refund < 0 || refund > 30) found.refund = "Escribe entre 0 y 30 días.";
			if (!clabe) found.clabe = "Para cobrar un apartado agrega tu CLABE: así el cliente sabe dónde transferir.";
		}
		if (clabe && !/^\d{18}$/.test(clabe)) found.clabe = "La CLABE interbancaria tiene 18 dígitos.";
		setErrors(found);
		if (Object.keys(found).length > 0) return;
		setSaving(true);
		try {
			await updateBusiness(business.id, {
				deposit_required: required,
				deposit_amount: amount,
				...(required ? { deposit_hold_minutes: hold, deposit_refund_days: refund } : null),
			});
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
				<View
					style={{
						borderRadius: 8,
						borderWidth: 1,
						borderColor: colors.borderLight,
						backgroundColor: colors.surfaceLight,
						padding: Spacing.md,
						gap: 4,
					}}
				>
					<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
						Tu cuenta con Coco
					</Text>
					{debt !== null && (
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
							{debt >= 0
								? `Saldo por pagar: $${debt.toFixed(2)}`
								: `Saldo a tu favor: $${Math.abs(debt).toFixed(2)}`}
						</Text>
					)}
					{fees && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Cuota por uso de la plataforma:{" "}
							{(fees.fee_order_fixed ?? 0) > 0
								? `$${fees.fee_order_fixed.toFixed(2)}`
								: `${fees.fee_order_percent ?? 0}% del subtotal`}{" "}
							por cada pedido entregado o recogido en tienda. Se paga a Coco en el corte, fuera de la app.
						</Text>
					)}
					{ledger.map((r) => (
						<View key={r.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm }}>
							<Text style={{ flex: 1, color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={1}>
								{new Date(r.created_at).toLocaleDateString("es-MX", { timeZone: timezone, day: "2-digit", month: "short" })} ·{" "}
								{r.note ?? LEDGER_LABEL[r.kind] ?? "Movimiento"}
							</Text>
							<Text
								style={{
									color: r.amount > 0 ? colors.textPrimaryLight : colors.success,
									fontSize: FontSize.sm,
								}}
							>
								{r.amount > 0 ? "+" : "-"}${Math.abs(r.amount).toFixed(2)}
							</Text>
						</View>
					))}
				</View>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					El apartado es el costo mínimo que se conserva si el cliente no asiste a su cita. Se
					paga por transferencia, aparte de la app, y el cliente adjunta su comprobante para que tú
					confirmes cuando lo recibes. Nunca será mayor al precio del servicio.
				</Text>
				<ToggleField
					label="Pedir apartado"
					value={required}
					onValueChange={(v) => {
						setRequired(v);
						setErrors({});
					}}
					disabled={saving}
					activeDescription="El cliente transfiere un apartado para confirmar su cita."
					inactiveDescription="Atiendes sin apartado. Si un cliente no llega, puedes reportarlo con capturas de evidencia y la plataforma le dará una advertencia o suspenderá su cuenta."
				/>
				{settings && (
					<View
						style={{
							borderRadius: 8,
							borderWidth: 1,
							borderColor: colors.borderLight,
							backgroundColor: colors.surfaceLight,
							padding: Spacing.md,
							gap: 4,
						}}
					>
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
							Comisión de la plataforma
						</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							{(settings.service_commission_fixed ?? 0) > 0
								? `$${settings.service_commission_fixed.toFixed(2)} por cada cita cuyo apartado se confirma como recibido.`
								: `${settings.service_commission_percent ?? 0}% del apartado de cada cita.`}{" "}
							Se cobra cuando la cita se realiza o el cliente no asiste, y se suma a tu adeudo con la
							plataforma.
							{(settings.service_commission_min ?? 0) > 0
								? ` La comisión mínima por cita es de $${settings.service_commission_min.toFixed(0)}.`
								: ""}
						</Text>
						{(settings.service_cancel_fee_percent ?? 0) > 0 && (
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
								Cancelar una cita ya aceptada es gratis durante los primeros{" "}
								{settings.service_cancel_grace_minutes ?? 0} min; después se te cobra{" "}
								{settings.service_cancel_fee_percent}% de esa comisión.
							</Text>
						)}
						{(settings.service_unconfirmed_limit ?? 0) > 0 && (
							<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
								Si dejas vencer {countOf(settings.service_unconfirmed_limit, "cita")} sin confirmar en{" "}
								{countOf(settings.service_unconfirmed_days ?? 0, "día")}, tu negocio se suspende.
							</Text>
						)}
						{required && Number(deposit) > 0 && (
							<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm }}>
								Con un apartado de ${Number(deposit).toFixed(0)}: comisión de $
								{serviceCommission(settings, Number(deposit)).toFixed(2)}.
							</Text>
						)}
						{(settings.service_min_deposit ?? 0) > 0 && (
							<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
								Apartado mínimo para recibir citas: ${settings.service_min_deposit.toFixed(0)}.
							</Text>
						)}
					</View>
				)}
				{required && (<>
				<InputField
					label="Apartado máximo por cita (MXN)"
					placeholder="50"
					value={deposit}
					keyboardType="numeric"
					maxLength={7}
					error={errors.deposit}
					onChangeText={(v) => {
						setDeposit(v.replace(/[^0-9.]/g, ""));
						clearError("deposit");
					}}
					editable={!saving}
					showLabel
				/>
				<InputField
					label="Tiempo para pagar el apartado (minutos)"
					placeholder="60"
					value={holdMinutes}
					keyboardType="number-pad"
					maxLength={4}
					error={errors.hold}
					onChangeText={(v) => {
						setHoldMinutes(v.replace(/\D/g, ""));
						clearError("hold");
					}}
					editable={!saving}
					showLabel
				/>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
					Si el cliente no paga el apartado en ese tiempo, la cita se cancela sola y el horario
					queda libre para otros clientes.
				</Text>
				<InputField
					label="Días de anticipación para devolver el apartado"
					placeholder="1"
					value={refundDays}
					keyboardType="number-pad"
					maxLength={2}
					error={errors.refund}
					onChangeText={(v) => {
						setRefundDays(v.replace(/\D/g, ""));
						clearError("refund");
					}}
					editable={!saving}
					showLabel
				/>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
					Si el cliente cancela con al menos esos días de anticipación se le devuelve el apartado (tú lo
					transfieres y subes el comprobante); con menos, lo conservas.
					{(settings?.service_refund_max_days ?? 0) > 0
						? ` La plataforma garantiza al cliente la devolución si cancela con ${settings!.service_refund_max_days} día(s) de anticipación; aunque pongas más, se aplican esos.`
						: ""}
				</Text>
				</>)}
				{required && (<>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold, marginTop: Spacing.sm }}>
					Datos para la transferencia
				</Text>
				<InputField label="Banco" placeholder="Ej. BBVA" value={bank.bankName}
					maxLength={60} onChangeText={(v) => setBank((b) => ({ ...b, bankName: v }))} editable={!saving && loaded} showLabel />
				<InputField label="Titular de la cuenta" placeholder="Nombre completo" value={bank.accountHolder}
					maxLength={100} onChangeText={(v) => setBank((b) => ({ ...b, accountHolder: v }))} editable={!saving && loaded} showLabel />
				<InputField label="CLABE interbancaria (18 dígitos)" placeholder="000000000000000000" value={bank.clabe}
					keyboardType="number-pad" maxLength={18} error={errors.clabe}
					onChangeText={(v) => {
						setBank((b) => ({ ...b, clabe: v.replace(/\D/g, "") }));
						clearError("clabe");
					}}
					editable={!saving && loaded} showLabel />
				<InputField label="Indicaciones (opcional)" placeholder="Ej. Pon tu nombre como concepto" value={bank.notes}
					maxLength={200} onChangeText={(v) => setBank((b) => ({ ...b, notes: v }))} editable={!saving && loaded} showLabel />
				</>)}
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
