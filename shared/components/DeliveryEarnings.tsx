import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { CocoLoader } from "@coco/shared/components/CocoLoader";
import { FilterButton, type FilterValues } from "@coco/shared/components/FilterButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { formatDateTimeIn } from "@coco/shared/utils/calendar";
import { countOf } from "@coco/shared/utils/plural";
import { fetchAllRows } from "@coco/shared/utils/fetchAllRows";

const PAGE = 20;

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

interface Delivery {
	id: string;
	name: string;
	amount: number;
	card: boolean;
	at: Date;
}

/**
 * Lo que el repartidor independiente ganó por cada envío entregado (misma cuenta que `driver_stats`). En efectivo se lo
 * queda de lo que cobra al cliente; con tarjeta se lo deposita Coco. Los envíos como repartidor propio de un negocio no
 * cuentan: ese dinero es del negocio.
 */
export const DeliveryEarnings = ({ refreshKey = 0 }: { refreshKey?: number }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const userId = useAppStore((state) => state.user?.id);
	const [period, setPeriod] = useState<FilterValues>({});
	const [shown, setShown] = useState(PAGE);
	const days = Number(period.days ?? 0);
	const key = `${days}|${refreshKey}`;
	const [result, setResult] = useState<{ key: string; rows: Delivery[]; failed: boolean }>();

	useEffect(() => {
		if (!userId) return;
		let current = true;
		// Sin periodo elegido, desde siempre.
		const since = new Date(days ? Date.now() - days * 86_400_000 : 0).toISOString();
		fetchAllRows((from, to) =>
			supabase
				.from("orders")
				.select("id, kind, delivery_cost, driver_fee, payment_method, delivered_at, updated_at, business:businesses(name)")
				.eq("driver_id", userId)
				.eq("driver_type", "independent")
				.eq("status", "delivered")
				.gte("delivered_at", since)
				.order("delivered_at", { ascending: false })
				.order("id")
				.range(from, to),
		).then(({ data, error }) => {
				if (error) console.error("Error cargando envíos:", error);
				if (!current) return;
				const rows = data.map((o) => ({
					id: o.id,
					name: o.kind === "errand" ? "Mandado" : (o.business?.name ?? "Envío"),
					amount: Number(o.kind === "errand" ? o.delivery_cost : o.driver_fee) || 0,
					card: o.payment_method === "card",
					at: new Date(o.delivered_at ?? o.updated_at ?? 0),
				}));
				setResult({ key, rows, failed: !!error });
			});
		return () => {
			current = false;
		};
	}, [supabase, userId, days, key]);

	const loading = result?.key !== key;
	const rows = loading ? [] : result.rows;
	const total = rows.reduce((sum, r) => sum + r.amount, 0);
	const muted = { color: colors.textSecondaryLight, fontSize: FontSize.sm };

	return (
		<View style={{ gap: Spacing.sm }}>
			<View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.md }}>
				<FilterButton
					groups={PERIODS}
					values={period}
					onChange={(values) => {
						setPeriod(values);
						setShown(PAGE);
					}}
				/>
				<View style={{ flex: 1, alignItems: "flex-end" }}>
					<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.xl, fontWeight: FontWeight.bold }}>${total.toFixed(2)}</Text>
					<Text style={muted}>{countOf(rows.length, "envío", "envíos")}</Text>
				</View>
			</View>
			{loading ? (
				<View style={{ alignItems: "center", paddingVertical: Spacing.lg }}>
					<CocoLoader fullScreen={false} size={64} color={colors.driverBg} />
				</View>
			) : rows.length === 0 ? (
				<Text style={muted}>{result.failed ? "No se pudieron cargar los envíos." : "Aún no hay envíos como repartidor independiente en este periodo."}</Text>
			) : (
				rows.slice(0, shown).map((r) => (
					<View
						key={r.id}
						style={{ flexDirection: "row", gap: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderLight }}
					>
						<View style={{ flex: 1 }}>
							<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{r.name}</Text>
							<Text style={muted}>
								{formatDateTimeIn(r.at, { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })} ·{" "}
								{r.card ? "Tarjeta: te lo deposita Coco" : "Efectivo del cliente"}
							</Text>
						</View>
						<Text style={{ color: colors.success, fontWeight: FontWeight.bold }}>+${r.amount.toFixed(2)}</Text>
					</View>
				))
			)}
			{rows.length > shown && <SecondaryButton title="Ver más" onPress={() => setShown((n) => n + PAGE)} />}
		</View>
	);
};
