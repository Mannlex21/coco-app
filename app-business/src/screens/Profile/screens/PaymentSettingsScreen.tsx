import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";
import {
	View,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	useBusiness,
	useBusinessPaymentInfo,
	usePlatformSettings,
} from "@coco/shared/hooks/supabase";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { InputField, PrimaryButton, ScreenHeader, ToggleField } from "@coco/shared/components";
import { countOf } from "@coco/shared/utils/plural";
import { BillingPanel } from "@coco/shared/components/BillingPanel";

const LEDGER_LABEL: Record<string, string> = {
	platform_fee: "Cuota por pedido",
	free_shipping_credit: "Envío gratis patrocinado por Coco",
	payment: "Pago registrado",
	charge: "Cargo",
	adjustment: "Ajuste",
};

/** Cuenta con Coco (todos los negocios), apartado de citas, anticipo de encargos y datos bancarios. */
export const PaymentSettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const keys = useFormKeys();
	const validation = useFormErrors();
	const business = useAppStore((s) => s.activeBusiness);
	const { updateBusiness } = useBusiness();
	const hasService = business?.fulfillmentModes.includes("service") ?? false;
	const hasProducts = business?.fulfillmentModes.some((m) => m !== "service") ?? false;
	const [preorderPercent, setPreorderPercent] = useState(business?.preorderDepositPercent ?? 0);
	const { info, loaded, save } = useBusinessPaymentInfo(business?.id);
	const settings = usePlatformSettings("service_");
	const supabase = useSupabaseContext();
	const fees = usePlatformSettings("fee_");
	// Movimientos del saldo con la plataforma (el saldo y el pago los muestra BillingPanel).
	const [ledger, setLedger] = useState<
		{ id: string; kind: string; amount: number; note: string | null; created_at: string }[]
	>([]);
	useEffect(() => {
		if (!business) return;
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

	// Hace falta cuenta bancaria si se cobra algo por adelantado.
	const needsBank = (hasService && required) || (hasProducts && preorderPercent > 0);

	const handleSave = async () => {
		if (!business) return;
		// Sin apartado el monto no aplica: se guarda en 0 y las inasistencias se reportan a la plataforma.
		const amount = required ? Number(deposit) : 0;
		const refund = Number(refundDays);
		const hold = Number(holdMinutes);
		const clabe = bank.clabe.replace(/\s/g, "");
		const minDeposit = settings?.service_min_deposit ?? 0;
		const found: typeof errors = {};
		if (hasService && required) {
			if (deposit.trim() === "" || Number.isNaN(amount) || amount <= 0) found.deposit = "Escribe un monto mayor a 0";
			else if (amount < minDeposit) found.deposit = `Mínimo $${minDeposit.toFixed(0)} para recibir citas`;
			if (!Number.isInteger(hold) || hold < 15 || hold > 2880) found.hold = "Entre 15 y 2880 minutos";
			if (!Number.isInteger(refund) || refund < 0 || refund > 30) found.refund = "Entre 0 y 30 días";
		}
		if (needsBank && !clabe) found.clabe = "Agrega tu CLABE para cobrar por adelantado";
		if (clabe && !/^\d{18}$/.test(clabe)) found.clabe = "La CLABE tiene 18 dígitos";
		setErrors(found);
		if (!validation.report(found)) return;
		setSaving(true);
		try {
			await updateBusiness(business.id, {
				preorder_deposit_percent: hasProducts ? preorderPercent : 0,
				...(hasService ? { deposit_required: required, deposit_amount: amount } : null),
				...(hasService && required ? { deposit_hold_minutes: hold, deposit_refund_days: refund } : null),
			});
			await save({ ...bank, clabe });
			validation.notice.show("success", "Guardado: tus clientes verán estos datos");
		} catch (error: any) {
			validation.notice.show("error", error?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
		} finally {
			setSaving(false);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title={hasService ? "Apartado y cobros" : "Cobros y cuenta con Coco"} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<KeyboardAwareScrollView
				ref={validation.scrollRef as any}
				contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm, paddingBottom: 20 }}
			>
				{business && <BillingPanel businessId={business.id} />}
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
						Movimientos
					</Text>
					{fees && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Cuota por uso de la plataforma:{" "}
							{(fees.fee_order_fixed ?? 0) > 0
								? `$${fees.fee_order_fixed.toFixed(2)}`
								: `${fees.fee_order_percent ?? 0}% del subtotal`}{" "}
							por cada pedido entregado o recogido en tienda. Se paga a Coco en el corte, por transferencia.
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
				{hasService && (<>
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
							${(fees?.fee_service_fixed ?? 0).toFixed(2)} por cada cita realizada, con o sin apartado, y por
							cada inasistencia en la que conservas el apartado. Se suma a tu adeudo con la plataforma.
						</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Cancelar una cita confirmada con menos de {settings.service_late_cancel_hours ?? 24} h de
							anticipación también cobra la comisión.
						</Text>
						{(settings.service_unconfirmed_limit ?? 0) > 0 && (
							<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
								Si dejas vencer {countOf(settings.service_unconfirmed_limit, "cita")} sin confirmar en{" "}
								{countOf(settings.service_unconfirmed_days ?? 0, "día")}, tu negocio se suspende.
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
				<View ref={validation.field("deposit")} collapsable={false}>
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
						{...keys.next(0)}
					/>
				</View>
				<View ref={validation.field("hold")} collapsable={false}>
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
						{...keys.next(1)}
					/>
				</View>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
					Si el cliente no paga el apartado en ese tiempo, la cita se cancela sola y el horario
					queda libre para otros clientes.
				</Text>
				<View ref={validation.field("refund")} collapsable={false}>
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
						{...keys.next(2)}
					/>
				</View>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
					Si el cliente cancela con al menos esos días de anticipación se le devuelve el apartado (tú lo
					transfieres y subes el comprobante); con menos, lo conservas.
					{(settings?.service_refund_max_days ?? 0) > 0
						? ` La plataforma garantiza al cliente la devolución si cancela con ${settings!.service_refund_max_days} día(s) de anticipación; aunque pongas más, se aplican esos.`
						: ""}
				</Text>
				</>)}
				</>)}
				{hasProducts && (
					<View style={{ gap: Spacing.sm }}>
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>Anticipo en encargos</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Para los productos que se piden con anticipación. El cliente transfiere ese porcentaje, tú confirmas que llegó y al
							entregar solo se cobra el resto.
						</Text>
						<View style={{ flexDirection: "row", gap: Spacing.sm }}>
							{[0, 20, 30, 50].map((p) => (
								<TouchableOpacity
									key={p}
									onPress={() => {
										setPreorderPercent(p);
										clearError("clabe");
									}}
									disabled={saving}
									style={{
										flex: 1,
										alignItems: "center",
										paddingVertical: Spacing.sm,
										borderRadius: 8,
										backgroundColor: preorderPercent === p ? colors.businessBg : colors.inputBg,
									}}
								>
									<Text style={{ color: preorderPercent === p ? colors.textOnPrimary : colors.textPrimaryLight }}>
										{p === 0 ? "Sin anticipo" : `${p}%`}
									</Text>
								</TouchableOpacity>
							))}
						</View>
					</View>
				)}
				{needsBank && (<>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold, marginTop: Spacing.sm }}>
					Datos para la transferencia
				</Text>
				<InputField label="Banco" placeholder="Ej. BBVA" value={bank.bankName}
					maxLength={60} onChangeText={(v) => setBank((b) => ({ ...b, bankName: v }))} editable={!saving && loaded} showLabel {...keys.next(3)} />
				<InputField label="Titular de la cuenta" placeholder="Nombre completo" value={bank.accountHolder}
					maxLength={100} onChangeText={(v) => setBank((b) => ({ ...b, accountHolder: v }))} editable={!saving && loaded} showLabel {...keys.next(4)} />
				<View ref={validation.field("clabe")} collapsable={false}>
					<InputField label="CLABE interbancaria (18 dígitos)" placeholder="000000000000000000" value={bank.clabe}
						keyboardType="number-pad" maxLength={18} error={errors.clabe}
						onChangeText={(v) => {
							setBank((b) => ({ ...b, clabe: v.replace(/\D/g, "") }));
							clearError("clabe");
						}}
						editable={!saving && loaded} showLabel {...keys.next(5)} />
				</View>
				<InputField label="Indicaciones (opcional)" placeholder="Ej. Pon tu nombre como concepto" value={bank.notes}
						maxLength={200} onChangeText={(v) => setBank((b) => ({ ...b, notes: v }))} editable={!saving && loaded} showLabel {...keys.last(6, handleSave, saving)} />
				</>)}
			</KeyboardAwareScrollView>
			<StickyFooter notice={validation.notice} bar>
				<PrimaryButton
					title="Guardar"
					loading={saving}
					onPress={handleSave}
				/>
			</StickyFooter>
		</View>
	);
};
