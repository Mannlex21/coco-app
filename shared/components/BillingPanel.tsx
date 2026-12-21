import React, { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FormSection } from "@coco/shared/components/FormHeadings";
import type { CardForm } from "@coco/shared/components/CardPaymentModal";
import { PaySheet, toSavedCard, type Card } from "@coco/shared/components/PaySheet";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { feeRule, usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

interface Summary {
	balance: number;
	free_used: number;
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
export const BillingPanel = ({
	businessId,
	refreshKey,
	onPaid,
}: {
	businessId?: string;
	refreshKey?: number;
	/** El cargo con tarjeta pasó: hay que volver a consultar los movimientos. */
	onPaid?: () => void;
}) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const [data, setData] = useState<Summary | null>(null);
	const [failed, setFailed] = useState(false);
	const [choosing, setChoosing] = useState(false);
	const cardsOff = usePlatformSettings("billing_")?.billing_card === 0;
	const fees = usePlatformSettings("fee_");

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

	const cardForm = async (saved: Card | null): Promise<CardForm> => {
		const { publicKey, amount, email } = await mpPay();
		const title = `Pagar $${amount.toFixed(2)}`;
		if (!saved) return { title, publicKey, amount, email };
		return {
			title,
			publicKey,
			amount,
			savedCard: toSavedCard(saved),
		};
	};

	const charge = async (card: unknown) => {
		const { status } = await mpPay(card);
		await load();
		onPaid?.();
		return status === "approved"
			? { title: "Pago recibido", message: "Tu adeudo quedó registrado como pagado.", intent: "success" as const }
			: { title: "Pago en revisión", message: "No vuelvas a pagar: te avisamos cuando se acredite." };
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
			<FormSection title="Estado de tu cuenta" />
			{fees && (
				<Text style={sub}>
					{feeRule(fees, businessId ? "business" : "driver")}
					{data &&
						` Este mes llevas ${data.free_used} de ${(businessId ? fees.fee_free_orders : fees.fee_free_errands) ?? 0} gratis.`}
				</Text>
			)}
			<Text style={sub}>El corte es cada lunes; los adeudos pequeños se acumulan para el siguiente.</Text>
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

	const pay = data.balance > 0 && !pending;
	return layout(
		<View style={card}>
			<View style={styles.status}>
				<View style={[styles.badge, { backgroundColor: state.bg }]}>
					<Ionicons name={state.icon} size={28} color={state.tint} />
				</View>
				<View style={styles.info}>
					<Text style={strong}>{state.title}</Text>
					<Text style={sub}>{state.detail}</Text>
				</View>
			</View>
			{pending && (
				<Text style={sub}>Tu comprobante de ${data.last_receipt!.amount.toFixed(2)} está en revisión.</Text>
			)}
			{data.last_receipt?.status === "rejected" && (
				<Text style={[styles.sub, { color: colors.error }]}>
					Comprobante rechazado: {data.last_receipt.note}
				</Text>
			)}
			{pay &&
				(cardsOff && !data.bank.clabe ? (
					<Text style={sub}>Por ahora no hay formas de pago disponibles.</Text>
				) : (
					<PrimaryButton title="Pagar" icon="wallet-outline" onPress={() => setChoosing(true)} />
				))}
		</View>,
		<>
			<PaySheet
				visible={choosing}
				onClose={() => setChoosing(false)}
				businessId={businessId}
				balance={data.balance}
				dueAmount={data.due_amount}
				bank={data.bank}
				cardsOff={cardsOff}
				onCardForm={cardForm}
				onCharge={charge}
				onSent={load}
			/>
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
});
