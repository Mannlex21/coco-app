import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { CocoLoader } from "@coco/shared/components/CocoLoader";
import { Chip } from "@coco/shared/components/Chip";
import { FilterButton, type FilterValues } from "@coco/shared/components/FilterButton";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useLoaderGate } from "@coco/shared/hooks/useLoaderGate";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { formatMoney } from "@coco/shared/storefront/format";
import { formatDateTimeIn } from "@coco/shared/utils/calendar";

const LABEL: Record<string, string> = {
	platform_fee: "Cuota de Coco",
	free_shipping_credit: "Coco cubrió un envío gratis",
	card_sale: "Cobro con tarjeta",
	payment: "Pago a Coco",
	payout: "Depósito de Coco",
	charge: "Cargo",
	adjustment: "Ajuste",
};

const FILTERS = [
	{ id: "all", label: "Todos", kinds: Object.keys(LABEL) },
	{ id: "fees", label: "Cuotas y cargos", kinds: ["platform_fee", "charge"] },
	{ id: "payments", label: "Mis pagos", kinds: ["payment"] },
	{ id: "payouts", label: "Depósitos", kinds: ["payout"] },
	{ id: "credits", label: "Abonos de Coco", kinds: ["free_shipping_credit", "card_sale"] },
	{ id: "adjustments", label: "Ajustes", kinds: ["adjustment"] },
];

const PAGE = 20;
/** Alto mínimo de la lista: en pantallas muy chicas se desplaza además la página entera. */
const MIN_LIST_HEIGHT = 240;

const PERIODS = [
	{
		key: "days",
		title: "Periodo",
		options: [
			{ value: "7", label: "Últimos 7 días" },
			{ value: "30", label: "Últimos 30 días" },
			{ value: "90", label: "Últimos 3 meses" },
		],
	},
];

interface Movement {
	id: string;
	kind: string;
	amount: number;
	/** Solo el libro del negocio guarda el saldo que quedó. */
	balance_after?: number;
	note: string | null;
	created_at: string;
	order_id: string | null;
}

/** Verde «+»: Coco le da dinero. Rojo «−»: le paga a Coco. Sin signo: un cargo (o gratis). */
const useAmount = () => {
	const { colors } = useTheme();
	return (r: Movement) => {
		const amount = Number(r.amount);
		const paid = r.kind === "payment";
		const received = r.kind === "payout" || (!paid && amount < 0);
		return {
			tone: received || amount === 0 ? colors.success : paid ? colors.error : colors.textPrimaryLight,
			text: amount === 0 ? "Gratis" : `${received ? "+" : paid ? "−" : ""}${formatMoney(Math.abs(amount))}`,
		};
	};
};

interface MovementOrder {
	client_name: string | null;
	subtotal: number;
	stamp_discount: number;
	total: number;
	payment_method: string | null;
	created_at: string | null;
}

/** Todo lo que la lista no muestra de un movimiento, incluido su pedido. */
const MovementSheet = ({ movement, timeZone, onClose }: { movement: Movement; timeZone?: string; onClose: () => void }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const amount = useAmount()(movement);
	const [order, setOrder] = useState<MovementOrder | null>(null);

	useEffect(() => {
		if (!movement.order_id) return;
		let current = true;
		supabase
			.from("orders")
			.select("client_name, subtotal, stamp_discount, total, payment_method, created_at")
			.eq("id", movement.order_id)
			.maybeSingle()
			.then(({ data, error }) => {
				if (error) console.error("Error cargando el pedido del movimiento:", error);
				if (current) setOrder(data);
			});
		return () => {
			current = false;
		};
	}, [supabase, movement.order_id]);

	const when = (iso: string) =>
		formatDateTimeIn(new Date(iso), { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }, timeZone);
	const balance = movement.balance_after == null ? null : Number(movement.balance_after);
	const rows: [string, string | null | false | undefined][] = [
		["Fecha", when(movement.created_at)],
		["Detalle", movement.note],
		["Cliente", order?.client_name],
		["Pedido hecho", order?.created_at && when(order.created_at)],
		["Subtotal", order && formatMoney(Number(order.subtotal))],
		["Premio de sellos", !!order && Number(order.stamp_discount) > 0 && `-${formatMoney(Number(order.stamp_discount))}`],
		["Total", order && formatMoney(Number(order.total))],
		["Forma de pago", order?.payment_method && (order.payment_method === "card" ? "Tarjeta" : "Efectivo")],
		[balance != null && balance < 0 ? "A tu favor" : "Saldo después", balance != null && formatMoney(Math.abs(balance))],
	];

	return (
		<AnimatedModal visible onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<FormSection title={LABEL[movement.kind] ?? "Movimiento"} />
				<Text style={{ color: amount.tone, fontSize: FontSize.xl, fontWeight: FontWeight.bold }}>{amount.text}</Text>
				<ScrollView style={styles.body} contentContainerStyle={{ gap: Spacing.sm }}>
					{rows.map(
						([label, value]) =>
							!!value && (
								<View key={label} style={styles.detail}>
									<Text style={{ color: colors.textSecondaryLight }}>{label}</Text>
									<Text style={[styles.value, { color: colors.textPrimaryLight }]}>{value}</Text>
								</View>
							),
					)}
				</ScrollView>
				<SecondaryButton title="Cerrar" onPress={onClose} />
			</View>
		</AnimatedModal>
	);
};

/** Movimientos con Coco, filtrables: los del negocio o, sin negocio, los del repartidor. */
export const LedgerList = ({
	businessId,
	timeZone,
	refreshKey = 0,
}: {
	businessId?: string;
	timeZone?: string;
	/** Al cambiar, vuelve a consultar. */
	refreshKey?: number;
}) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const amountOf = useAmount();
	const [selected, setSelected] = useState<Movement | null>(null);
	const [filter, setFilter] = useState(FILTERS[0]);
	const [limit, setLimit] = useState(PAGE);
	const [period, setPeriod] = useState<FilterValues>({});
	const days = Number(period.days ?? 0);
	const key = `${filter.id}|${days}|${refreshKey}`;
	// Lo último que llegó y a qué consulta corresponde.
	const [result, setResult] = useState<{ key: string; limit: number; rows: Movement[]; failed: boolean }>();
	const loading = result?.key !== key || result.limit !== limit;
	// El loader cierra al menos una vuelta de su animación, aunque la respuesta llegue antes.
	const showLoader = useLoaderGate(loading);
	// Al pedir más, lo ya cargado se queda; al cambiar de filtro no se muestra nada hasta que cierre el loader.
	const rows = result?.key !== key || (showLoader && limit === PAGE) ? [] : result.rows;
	// El abono por envío gratis solo existe para negocios.
	const filters = businessId ? FILTERS : FILTERS.filter((f) => f.id !== "credits");

	useEffect(() => {
		let current = true;
		// La RLS deja ver al repartidor solo sus propios renglones.
		const query = businessId
			? supabase
					.from("business_ledger")
					.select("id, kind, amount, balance_after, note, created_at, order_id")
					.eq("business_id", businessId)
					.in("kind", filter.kinds)
			: supabase.from("driver_ledger").select("id, kind, amount, note, created_at, order_id").in("kind", filter.kinds);
		// Sin periodo elegido, desde siempre.
		const since = new Date(days ? Date.now() - days * 86_400_000 : 0).toISOString();
		query
			.gte("created_at", since)
			.order("created_at", { ascending: false })
			.limit(limit)
			.then(({ data, error }) => {
				if (error) console.error("Error cargando movimientos:", error);
				// Una respuesta de un filtro anterior que llega tarde no pisa la lista.
				if (current) setResult({ key, limit, rows: data ?? [], failed: !!error });
			});
		return () => {
			current = false;
		};
	}, [supabase, businessId, filter, days, key, limit]);

	const muted = { color: colors.textSecondaryLight, fontSize: FontSize.sm };

	return (
		<View style={{ flexGrow: 1, gap: Spacing.sm }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
				<FilterButton
					groups={PERIODS}
					values={period}
					onChange={(values) => {
						setPeriod(values);
						setLimit(PAGE);
					}}
				/>
				<ScrollView
					horizontal
					showsHorizontalScrollIndicator={false}
					contentContainerStyle={{ gap: Spacing.sm }}
				>
					{filters.map((f) => (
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
			</View>
			{/* La lista va fuera del flujo: así ocupa el espacio libre sin que sus renglones alarguen la página. */}
			<View style={{ flexGrow: 1, minHeight: MIN_LIST_HEIGHT }}>
				<ScrollView nestedScrollEnabled style={StyleSheet.absoluteFill} contentContainerStyle={{ flexGrow: 1 }}>
					{!showLoader && rows.length === 0 && (
						<Text style={muted}>
							{result?.failed
								? "No se pudieron cargar los movimientos."
								: "No hay movimientos con estos filtros."}
						</Text>
					)}
					{rows.map((r) => {
						const amount = amountOf(r);
						return (
							<Pressable
								key={r.id}
								onPress={() => setSelected(r)}
								accessibilityRole="button"
								accessibilityHint="Ver detalle"
								style={[styles.row, { borderBottomColor: colors.borderLight }]}
							>
								<View style={{ flex: 1 }}>
									<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
										{LABEL[r.kind] ?? "Movimiento"}
									</Text>
									<Text style={muted}>
										{formatDateTimeIn(new Date(r.created_at), { day: "2-digit", month: "short" }, timeZone)}
									</Text>
								</View>
								<Text style={{ color: amount.tone, fontWeight: FontWeight.bold }}>{amount.text}</Text>
								<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
							</Pressable>
						);
					})}
					{showLoader && (
						<View style={{ flexGrow: 1, alignItems: "center", justifyContent: "center" }}>
							<CocoLoader
								fullScreen={false}
								size={64}
								color={businessId ? colors.businessBg : colors.driverBg}
							/>
						</View>
					)}
					{!showLoader && rows.length === limit && (
						<SecondaryButton title="Ver más" onPress={() => setLimit((n) => n + PAGE)} />
					)}
				</ScrollView>
			</View>
			{selected && <MovementSheet movement={selected} timeZone={timeZone} onClose={() => setSelected(null)} />}
		</View>
	);
};

const styles = StyleSheet.create({
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1 },
	sheet: {
		flexShrink: 1,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	body: { flexGrow: 0, flexShrink: 1 },
	detail: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.md },
	value: { flexShrink: 1, textAlign: "right" },
});
