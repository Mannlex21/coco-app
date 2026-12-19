import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { useNotice } from "@coco/shared/components/StickyFooter";
import React, { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Text } from "@coco/shared/components/Typography";
import { CardPaymentModal, type CardForm } from "@coco/shared/components/CardPaymentModal";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { newRequestId } from "@coco/shared/utils/uuid";

interface Summary {
	balance: number;
	due_amount: number | null;
	due_at: string | null;
	blocked: boolean;
	bank: { name: string | null; holder: string | null; clabe: string | null };
	last_receipt: {
		amount: number;
		status: "pending" | "approved" | "rejected";
		note: string | null;
	} | null;
}

/** Adeudo con Coco: cuánto se debe, a dónde transferir y el comprobante. Sin `businessId` es la del repartidor. */
export const BillingPanel = ({ businessId, refreshKey }: { businessId?: string; refreshKey?: number }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const [data, setData] = useState<Summary | null>(null);
	const [failed, setFailed] = useState(false);
	const [amount, setAmount] = useState("");
	const [sending, setSending] = useState(false);
	const [paying, setPaying] = useState(false);
	const [form, setForm] = useState<CardForm | null>(null);
	const keys = useFormKeys();
	const notice = useNotice();
	const [amountError, setAmountError] = useState<string | null>(null);

	const load = useCallback(async () => {
		const { data: row, error } = await supabase.rpc(
			"billing_summary",
			businessId ? { p_business: businessId } : {},
		);
		setFailed(!!error);
		if (!error) setData(row as unknown as Summary);
	}, [supabase, businessId]);

	useEffect(() => {
		// Al pedir recarga o cambiar de negocio no se deja a la vista el saldo anterior.
		setData(null);
		setFailed(false);
		load();
		// Al volver a la app el saldo ya puede haber cambiado.
		const sub = AppState.addEventListener("change", (state) => state === "active" && load());
		return () => sub.remove();
	}, [load, refreshKey]);

	const mpPay = async (card?: unknown) => {
		const { data: res, error } = await supabase.functions.invoke("mp-pay", {
			body: { businessId, card },
		});
		if (error) {
			const detail = await error.context?.json?.().catch(() => null);
			throw new Error(detail?.error ?? "Revisa tu conexión e inténtalo de nuevo.");
		}
		return res;
	};

	const payOnline = async () => {
		setPaying(true);
		try {
			const { publicKey, amount, email, customerId, cardIds } = await mpPay();
			setForm({
				title: `Pagar $${amount.toFixed(2)}`,
				publicKey,
				brick: "payment",
				initialization: {
					amount,
					payer: { email, ...(customerId ? { customerId, cardsIds: cardIds } : null) },
				},
				paymentMethods: { creditCard: "all", debitCard: "all", maxInstallments: 1 },
			});
		} catch (error: any) {
			notice.show("error", error?.message ?? "No se pudo abrir el pago.");
		} finally {
			setPaying(false);
		}
	};

	const payCard = async (card: unknown) => {
		const { status } = await mpPay(card);
		setForm(null);
		await load();
		showDialog(
			status === "approved"
				? {
						title: "Pago recibido",
						message: "Tu adeudo quedó registrado como pagado.",
						intent: "success",
					}
				: {
						title: "Pago en revisión",
						message: "No vuelvas a pagar: te avisamos cuando se acredite.",
					},
		);
	};

	const send = async () => {
		const value = Number(amount.replace(",", "."));
		if (!(value > 0)) {
			setAmountError("Escribe cuánto transferiste");
			return notice.show("error", "Escribe cuánto transferiste");
		}
		const picked = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			quality: 0.7,
		});
		if (picked.canceled) return;
		setSending(true);
		try {
			const owner = businessId ?? (await supabase.auth.getUser()).data.user?.id;
			if (!owner) throw new Error("Vuelve a iniciar sesión.");
			const upload = await new StorageRepository(supabase).uploadPrivateImage(
				picked.assets[0].uri,
				businessId ? "merchants" : "drivers",
				owner,
				["fees", newRequestId()],
			);
			if (!upload.url) throw new Error(upload.error ?? "No se pudo subir la imagen.");
			const { error } = await supabase.rpc("submit_payment_receipt", {
				p_amount: value,
				p_image_path: upload.url,
				...(businessId ? { p_business: businessId } : null),
			});
			if (error) throw new Error(error.message);
			setAmount("");
			await load();
			showDialog({
				title: "Comprobante enviado",
				message: "Lo revisaremos y te avisamos.",
				intent: "success",
			});
		} catch (error: any) {
			notice.show("error", error?.message ?? "No se pudo enviar. Inténtalo de nuevo.");
		} finally {
			setSending(false);
		}
	};

	const card = [
		styles.card,
		{
			backgroundColor: colors.surfaceLight,
			borderColor: colors.borderLight,
		},
	];
	const strong = [styles.strong, { color: colors.textPrimaryLight }];
	const sub = [styles.sub, { color: colors.textSecondaryLight }];

	// Título y explicación siempre visibles; la tarjeta es solo el estatus.
	const layout = (status: React.ReactNode, extra?: React.ReactNode) => (
		<View style={styles.panel}>
			<Text style={strong}>Estado de tu cuenta</Text>
			<Text style={sub}>
				{businessId
					? "Coco te cobra una cuota por cada pedido."
					: "Coco te cobra una comisión por mandados y fletes."}{" "}
				El corte es cada lunes; los adeudos pequeños se acumulan para el siguiente.
			</Text>
			{status}
			{extra}
		</View>
	);

	if (failed) {
		return layout(
			<View style={card}>
				<Text style={sub}>No se pudo consultar tu cuenta con Coco.</Text>
				<PrimaryButton title="Reintentar" onPress={load} />
			</View>,
		);
	}
	if (!data) {
		return layout(
			<View style={card}>
				<Text style={[sub, styles.center]}>Cargando...</Text>
			</View>,
		);
	}

	const pending = data.last_receipt?.status === "pending";
	const due = data.due_at
		? new Date(data.due_at).toLocaleDateString("es-MX", {
				day: "numeric",
				month: "long",
			})
		: null;
	const money = `$${Math.abs(data.balance).toFixed(2)}`;
	const state: { icon: keyof typeof Ionicons.glyphMap; tint: string; bg: string; title: string; detail: string } =
		data.blocked
			? {
					icon: "alert-circle",
					tint: colors.error,
					bg: colors.errorLight,
					title: `Debes ${money}`,
					detail: "Tu corte venció y tu cuenta está pausada. Se reactiva en cuanto aprobemos tu pago.",
				}
			: data.balance > 0
				? {
						icon: "time",
						tint: colors.warning,
						bg: colors.warningLight,
						title: `Debes ${money}`,
						detail:
							data.due_amount && due
								? `Paga $${data.due_amount.toFixed(2)} antes del ${due}.`
								: "Entra en el siguiente corte.",
					}
				: data.balance < 0
					? {
							icon: "wallet",
							tint: colors.success,
							bg: colors.successLight,
							title: `A tu favor ${money}`,
							detail: "Coco te lo deposita a tu cuenta bancaria.",
						}
					: {
							icon: "checkmark-circle",
							tint: colors.success,
							bg: colors.successLight,
							title: "No debes nada",
							detail: "Estás al corriente.",
						};

	return layout(
		<View style={[card, styles.status]}>
			<View style={[styles.badge, { backgroundColor: state.bg }]}>
				<Ionicons name={state.icon} size={28} color={state.tint} />
			</View>
			<View style={styles.info}>
				<Text style={strong}>{state.title}</Text>
				<Text style={sub}>{state.detail}</Text>
			</View>
		</View>,
		<>
			<CardPaymentModal form={form} onClose={() => setForm(null)} onSubmit={payCard} />
			{data.balance > 0 && data.bank.clabe && (
				<Text style={sub} selectable>
					Transfiere a {data.bank.holder} · {data.bank.name} · CLABE {data.bank.clabe}
				</Text>
			)}
			{pending && (
				<Text style={sub}>Tu comprobante de ${data.last_receipt!.amount.toFixed(2)} está en revisión.</Text>
			)}
			{data.last_receipt?.status === "rejected" && (
				<Text style={[styles.sub, { color: colors.error }]}>
					Comprobante rechazado: {data.last_receipt.note}
				</Text>
			)}

			{data.balance > 0 && !pending && (
				<>
					<InputField
						money
						label="Monto que transferiste (MXN)"
						placeholder={String(data.due_amount ?? data.balance)}
						value={amount}
						keyboardType="numeric"
						maxLength={9}
						onChangeText={(v) => {
							setAmount(v.replace(/[^0-9.,]/g, ""));
							setAmountError(null);
						}}
						error={amountError}
						editable={!sending}
						showLabel
						{...keys.last(0)}
					/>
					<BottomNotice notice={notice} />
					<View style={styles.actions}>
						<PrimaryButton
							title="Subir comprobante"
							loading={sending}
							disabled={paying}
							onPress={send}
							style={styles.action}
						/>
						<PrimaryButton
							title="Pagar con tarjeta"
							loading={paying}
							disabled={sending}
							onPress={payOnline}
							style={styles.action}
						/>
					</View>
					<Text style={sub}>
						Con tarjeta pagas tu saldo completo en un solo pago (procesado por Mercado Pago) y se registra
						solo.
					</Text>
				</>
			)}
		</>,
	);
};

const styles = StyleSheet.create({
	panel: { gap: Spacing.sm },
	status: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	badge: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
	info: { flex: 1, gap: 2 },
	center: { textAlign: "center" },
	card: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
		gap: Spacing.sm,
	},
	strong: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	sub: { fontSize: FontSize.sm },
	actions: {
		flexDirection: "row",
		justifyContent: "center",
		gap: Spacing.sm,
	},
	action: { flex: 1 },
});
