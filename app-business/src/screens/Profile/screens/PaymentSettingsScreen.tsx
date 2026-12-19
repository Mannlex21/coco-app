import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { ScreenHeader } from "@coco/shared/components";
import { BillingPanel } from "@coco/shared/components/BillingPanel";
import { Chip } from "@coco/shared/components/Chip";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";

const LEDGER_LABEL: Record<string, string> = {
	platform_fee: "Cuota por pedido",
	free_shipping_credit: "Coco cubrió un envío gratis",
	payment: "Pago a Coco",
	charge: "Cargo",
	adjustment: "Ajuste",
	payout: "Depósito de Coco",
};

const FILTERS = [
	{ id: "all", label: "Todos", kinds: Object.keys(LEDGER_LABEL) },
	{ id: "fees", label: "Cuotas y cargos", kinds: ["platform_fee", "charge"] },
	{ id: "payments", label: "Mis pagos", kinds: ["payment"] },
	{ id: "payouts", label: "Depósitos", kinds: ["payout"] },
	{ id: "credits", label: "Abonos de Coco", kinds: ["free_shipping_credit"] },
	{ id: "adjustments", label: "Ajustes", kinds: ["adjustment"] },
];

const PAGE = 20;

/** Saldo del negocio con Coco: adeudo, pago y movimientos filtrables. */
export const PaymentSettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const business = useAppStore((s) => s.activeBusiness);
	const supabase = useSupabaseContext();
	const fees = usePlatformSettings("fee_");
	// Movimientos del saldo con la plataforma (el saldo y el pago los muestra BillingPanel).
	const [ledger, setLedger] = useState<
		{ id: string; kind: string; amount: number; balance: number; note: string | null; created_at: string }[]
	>([]);
	const [filter, setFilter] = useState(FILTERS[0]);
	const [limit, setLimit] = useState(PAGE);
	useEffect(() => {
		if (!business) return;
		let current = true;
		supabase
			.from("business_ledger")
			.select("id, kind, amount, balance_after, note, created_at")
			.eq("business_id", business.id)
			.in("kind", filter.kinds)
			.order("created_at", { ascending: false })
			.limit(limit)
			.then(({ data }) => {
				// Una respuesta de un filtro anterior que llega tarde no pisa la lista.
				if (current)
					setLedger(
						(data ?? []).map((r) => ({ ...r, amount: Number(r.amount), balance: Number(r.balance_after) })),
					);
			});
		return () => {
			current = false;
		};
	}, [supabase, business, filter, limit]);

	const muted = { color: colors.textSecondaryLight, fontSize: FontSize.sm };

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Saldo y movimientos" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<KeyboardAwareScrollView
				contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm, paddingBottom: 20 }}
			>
				{business && <BillingPanel businessId={business.id} />}
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg, fontWeight: FontWeight.bold }}>
					Movimientos
				</Text>
				{fees && (
					<Text style={muted}>
						Cuota:{" "}
						{(fees.fee_order_fixed ?? 0) > 0
							? `$${fees.fee_order_fixed.toFixed(2)}`
							: `${fees.fee_order_percent ?? 0}% del subtotal`}{" "}
						por pedido entregado o recogido. «+» aumenta tu adeudo y «−» lo reduce.
					</Text>
				)}
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					contentContainerStyle={{ gap: Spacing.sm }}
				>
					{FILTERS.map((f) => (
						<Chip
							key={f.id}
							label={f.label}
							active={filter.id === f.id}
							onPress={() => {
								setFilter(f);
								setLimit(PAGE);
							}}
						/>
					))}
				</ScrollView>
				{ledger.length === 0 && <Text style={muted}>No hay movimientos de este tipo.</Text>}
				{ledger.map((r) => (
					<View
						key={r.id}
						style={{
							flexDirection: "row",
							gap: Spacing.sm,
							paddingVertical: Spacing.sm,
							borderBottomWidth: 1,
							borderBottomColor: colors.borderLight,
						}}
					>
						<View style={{ flex: 1 }}>
							<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
								{LEDGER_LABEL[r.kind] ?? "Movimiento"}
							</Text>
							{!!r.note && <Text style={muted}>{r.note}</Text>}
							<Text style={muted}>
								{new Date(r.created_at).toLocaleString("es-MX", {
									timeZone: timezone,
									day: "2-digit",
									month: "short",
									hour: "2-digit",
									minute: "2-digit",
								})}
							</Text>
						</View>
						<View style={{ alignItems: "flex-end" }}>
							<Text
								style={{
									color: r.amount > 0 && r.kind !== "payout" ? colors.textPrimaryLight : colors.success,
									fontWeight: FontWeight.bold,
								}}
							>
								{r.kind === "payout" ? "" : r.amount > 0 ? "+" : "−"}${Math.abs(r.amount).toFixed(2)}
							</Text>
							<Text style={muted}>
								{r.balance < 0 ? "A tu favor" : "Saldo"} ${Math.abs(r.balance).toFixed(2)}
							</Text>
						</View>
					</View>
				))}
				{ledger.length === limit && (
					<SecondaryButton title="Ver más" onPress={() => setLimit((n) => n + PAGE)} />
				)}
			</KeyboardAwareScrollView>
		</View>
	);
};
