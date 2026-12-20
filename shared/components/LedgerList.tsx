import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { CocoLoader } from "@coco/shared/components/CocoLoader";
import { Chip } from "@coco/shared/components/Chip";
import { FilterButton, type FilterValues } from "@coco/shared/components/FilterButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useLoaderGate } from "@coco/shared/hooks/useLoaderGate";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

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
}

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
					.select("id, kind, amount, balance_after, note, created_at")
					.eq("business_id", businessId)
					.in("kind", filter.kinds)
			: supabase.from("driver_ledger").select("id, kind, amount, note, created_at").in("kind", filter.kinds);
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
						const amount = Number(r.amount);
						// Verde «+»: Coco le da dinero. Rojo «−»: le paga a Coco. Negro sin signo: un cargo.
						const paid = r.kind === "payment";
						const received = r.kind === "payout" || (!paid && amount < 0);
						const tone = received ? colors.success : paid ? colors.error : colors.textPrimaryLight;
						const balance = r.balance_after == null ? null : Number(r.balance_after);
						return (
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
										{LABEL[r.kind] ?? "Movimiento"}
									</Text>
									{!!r.note && <Text style={muted}>{r.note}</Text>}
									<Text style={muted}>
										{new Date(r.created_at).toLocaleString("es-MX", {
											timeZone,
											day: "2-digit",
											month: "short",
											hour: "2-digit",
											minute: "2-digit",
										})}
									</Text>
								</View>
								<View style={{ alignItems: "flex-end" }}>
									<Text style={{ color: tone, fontWeight: FontWeight.bold }}>
										{received ? "+" : paid ? "−" : ""}${Math.abs(amount).toFixed(2)}
									</Text>
									{balance != null && (
										<Text style={muted}>
											{balance < 0 ? "A tu favor" : "Saldo"} ${Math.abs(balance).toFixed(2)}
										</Text>
									)}
								</View>
							</View>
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
		</View>
	);
};
