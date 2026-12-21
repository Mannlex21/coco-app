import { useCallback, useState } from "react";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { InputField, PrimaryButton, ScreenHeader, ToggleField } from "@coco/shared/components";
import { Chip } from "@coco/shared/components/Chip";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useBusiness, useBusinessPaymentInfo, usePlatformSettings } from "@coco/shared/hooks/supabase";
import { feeRule } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { countOf } from "@coco/shared/utils/plural";

/** Apartado de citas y anticipo de encargos de un negocio (se entra desde Información del negocio). */
export const DepositSettingsScreen = ({ route, navigation }: any) => {
	const { colors } = useTheme();
	const keys = useFormKeys();
	const validation = useFormErrors();
	const business = useBusinessStore((s) => s.businesses.find((b) => b.id === route.params?.businessId));
	const { updateBusiness } = useBusiness();
	const hasService = business?.fulfillmentModes.includes("service") ?? false;
	const hasProducts = business?.fulfillmentModes.some((m) => m !== "service") ?? false;
	const [preorderPercent, setPreorderPercent] = useState(business?.preorderDepositPercent ?? 0);
	const { info, loaded, reload } = useBusinessPaymentInfo(business?.id);
	const settings = usePlatformSettings("service_");
	const fees = usePlatformSettings("fee_");

	const [deposit, setDeposit] = useState(String(business?.depositAmount ?? 0));
	const [holdMinutes, setHoldMinutes] = useState(String(business?.depositHoldMinutes ?? 60));
	const [refundDays, setRefundDays] = useState(String(business?.depositRefundDays ?? 1));
	const [required, setRequired] = useState(business?.depositRequired ?? true);
	const [saving, setSaving] = useState(false);
	// Errores de validación, cada uno bajo su campo (los fallos del servidor sí van en diálogo).
	const [errors, setErrors] = useState<Partial<Record<"deposit" | "hold" | "refund" | "clabe", string>>>({});
	const clearError = (key: keyof typeof errors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

	// Al volver de registrar la cuenta.
	useFocusEffect(
		useCallback(() => {
			reload().catch(() => {});
		}, [reload]),
	);

	// Hace falta cuenta bancaria si se cobra algo por adelantado.
	const needsBank = (hasService && required) || (hasProducts && preorderPercent > 0);

	const handleSave = async () => {
		if (!business) return;
		// Sin apartado el monto no aplica: se guarda en 0 y las inasistencias se reportan a la plataforma.
		const amount = required ? Number(deposit) : 0;
		const refund = Number(refundDays);
		const hold = Number(holdMinutes);
		const minDeposit = settings?.service_min_deposit ?? 0;
		const found: typeof errors = {};
		if (hasService && required) {
			if (deposit.trim() === "" || Number.isNaN(amount) || amount <= 0)
				found.deposit = "Escribe un monto mayor a 0";
			else if (amount < minDeposit) found.deposit = `Mínimo $${minDeposit.toFixed(0)} para recibir citas`;
			if (!Number.isInteger(hold) || hold < 15 || hold > 2880) found.hold = "Entre 15 y 2880 minutos";
			if (!Number.isInteger(refund) || refund < 0 || refund > 30) found.refund = "Entre 0 y 30 días";
		}
		if (needsBank && loaded && !info?.clabe) found.clabe = "Registra tu CLABE para cobrar por adelantado";
		setErrors(found);
		if (!validation.report(found)) return;
		setSaving(true);
		try {
			await updateBusiness(business.id, {
				preorder_deposit_percent: hasProducts ? preorderPercent : 0,
				...(hasService ? { deposit_required: required, deposit_amount: amount } : null),
				...(hasService && required ? { deposit_hold_minutes: hold, deposit_refund_days: refund } : null),
			});
			validation.notice.show("success", "Guardado");
		} catch (error: any) {
			validation.notice.show("error", error?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
		} finally {
			setSaving(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title="Apartado y anticipos"
				subtitle={business?.name}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<KeyboardAwareScrollView
				ref={validation.scrollRef as any}
				contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm, paddingBottom: 20 }}
			>
				{hasService && (
					<>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Se conserva si el cliente no asiste. Lo transfiere a tu cuenta y tú confirmas que llegó.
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
						{required && (
							<>
								<View ref={validation.field("deposit")} collapsable={false}>
									<InputField money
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
									Si no paga a tiempo, la cita se cancela sola.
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
										{...keys.last(2, handleSave, saving)}
									/>
								</View>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
									Con esa anticipación se le devuelve; con menos, lo conservas.
									{(settings?.service_refund_max_days ?? 0) > 0
										? ` Coco la garantiza desde ${settings!.service_refund_max_days} día(s) antes.`
										: ""}
								</Text>
							</>
						)}
					</>
				)}
				{hasProducts && (
					<View style={{ gap: Spacing.sm }}>
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
							Anticipo en encargos
						</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Para lo que se pide con anticipación; al entregar se cobra el resto.
						</Text>
						<View style={{ flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm }}>
							{[0, 20, 30, 50].map((p) => (
								<Chip
									key={p}
									label={p === 0 ? "Sin anticipo" : `${p}%`}
									active={preorderPercent === p}
									disabled={saving}
									onPress={() => {
										setPreorderPercent(p);
										clearError("clabe");
									}}
								/>
							))}
						</View>
					</View>
				)}
				{needsBank && (
					<View ref={validation.field("clabe")} collapsable={false}>
						<SecondaryButton
							title={
								info?.clabe
									? `Cuenta bancaria •••• ${info.clabe.slice(-4)}`
									: "Registrar cuenta bancaria"
							}
							onPress={() => navigation.navigate("Cards", { businessId: business?.id })}
						/>
						{!!errors.clabe && (
							<Text style={{ color: colors.error, fontSize: FontSize.sm }}>{errors.clabe}</Text>
						)}
					</View>
				)}
				{hasService && settings && (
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
							{fees ? `${feeRule(fees, "business")} ` : ""}
							Una inasistencia en la que conservas el apartado cuenta como cita. Se suma a tu adeudo con la
							plataforma.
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
			</KeyboardAwareScrollView>
			<StickyFooter notice={validation.notice} bar>
				<PrimaryButton title="Guardar" loading={saving} onPress={handleSave} />
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};
