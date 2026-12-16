import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PrimaryButton } from "@coco/shared/components";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { countOf } from "@coco/shared/utils/plural";
import { useDialog } from "@coco/shared/providers";
import {
	endPromotion,
	getLaunchDate,
	getLaunchPaused,
	getWelcomeUntil,
	listPromotions,
	setLaunchDate,
	setLaunchPaused,
	setWelcomeUntil,
	type Promotion,
} from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionButton, Body, Card, Empty, ErrorState, Loading, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { PromotionModal } from "@/components/PromotionModal";

const AUDIENCE = { business: "Todos los negocios", driver: "Todos los repartidores", all: "Negocios y repartidores" };

const day = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" });

const load = async () => {
	const [launch, paused, welcomeUntil, promotions] = await Promise.all([getLaunchDate(), getLaunchPaused(), getWelcomeUntil(), listPromotions()]);
	return { launch, paused, welcomeUntil, promotions };
};

export const PromotionsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { busy, run } = useRunAction();
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(load, []);
	const [creating, setCreating] = useState(false);
	const [editingDate, setEditingDate] = useState<"launch" | "welcome" | null>(null);

	const insets = useSafeAreaInsets();

	const targetOf = (p: Promotion) =>
		p.target_name ?? (p.filter_label ? `${p.filter_label} · ${countOf(p.targets, "cuenta")}` : AUDIENCE[p.audience]);

	const togglePause = () => {
		if (!data) return;
		const paused = !data.paused;
		showDialog({
			title: paused ? "Pausar apertura" : "Reanudar apertura",
			message: paused
				? "Mientras esté en pausa se cobra todo, como si no hubiera fecha (las promociones siguen aplicando)."
				: "Vuelven los meses gratis según la fecha de apertura.",
			intent: paused ? "error" : "info",
			type: "options",
			onConfirm: async () => {
				if (await run(() => setLaunchPaused(paused))) reload();
			},
		});
	};

	const end = (p: Promotion) =>
		showDialog({
			title: "Terminar promoción",
			message: `${p.percent} % para ${targetOf(p)}. Deja de aplicar de inmediato.`,
			intent: "error",
			type: "options",
			onConfirm: async () => {
				if (await run(() => endPromotion(p.id))) reload();
			},
		});

	return (
		<StackScreen title="Apertura y promociones" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh} bottomSpace={96}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Sin fecha de apertura se cobra todo. Con fecha, no se cobra antes de ese día y desde ahí cada negocio y
						repartidor tiene sus meses gratis (el número está en Ajustes).
					</Text>
					<Card style={styles.flush}>
						<Row
							title="Fecha de apertura"
							subtitle={!data.launch ? "Sin fijar: se cobra todo" : data.paused ? `${data.launch} · En pausa: se cobra todo` : data.launch}
							onPress={() => setEditingDate("launch")}
						/>
						<Row
							last
							title="Último día para ganar meses gratis"
							subtitle={data.welcomeUntil ? `Cuentas aprobadas hasta el ${data.welcomeUntil}` : "Sin fecha límite"}
							onPress={() => setEditingDate("welcome")}
						/>
					</Card>
					{!!data.launch && (
						<ActionButton
							label={data.paused ? "Reanudar apertura" : "Pausar apertura"}
							icon={data.paused ? "play-outline" : "pause-outline"}
							onPress={togglePause}
							disabled={busy}
						/>
					)}

					<SectionTitle>Promociones vigentes y programadas</SectionTitle>
					{data.promotions.length === 0 ? (
						<Empty icon="pricetag-outline" title="Sin promociones" />
					) : (
						<Card style={styles.flush}>
							{data.promotions.map((p, i) => (
								<Row
									key={p.id}
									last={i === data.promotions.length - 1}
									title={targetOf(p)}
									subtitle={`Del ${day(p.starts_at)} al ${day(p.ends_at)}${p.note ? ` · ${p.note}` : ""}`}
									onPress={() => end(p)}
									right={<Text style={[styles.value, { color: colors.textPrimaryLight }]}>{p.percent} %</Text>}
								/>
							))}
						</Card>
					)}
				</Body>
			)}

			{!!data && !loading && (
				<View pointerEvents="box-none" style={[styles.floating, { bottom: insets.bottom + Spacing.md }]}>
					<PrimaryButton title="Nueva promoción" leftIcon="add" onPress={() => setCreating(true)} style={styles.floatingButton} />
				</View>
			)}

			<PromotionModal visible={creating} onClose={() => setCreating(false)} onCreated={reload} />
			<FormModal
				visible={!!editingDate}
				title={editingDate === "welcome" ? "Último día para ganar meses gratis" : "Fecha de apertura"}
				message={
					editingDate === "welcome"
						? "Las cuentas aprobadas hasta ese día reciben sus meses completos. Vacío = sin límite."
						: "Déjalo vacío si aún no abres: mientras no haya fecha se cobra todo."
				}
				loading={busy}
				fields={[
					{
						key: "date",
						type: "date",
						label: "Fecha",
						initial: (editingDate === "welcome" ? data?.welcomeUntil : data?.launch) ?? "",
						placeholder: "2027-02-01",
					},
				]}
				onClose={() => setEditingDate(null)}
				onSubmit={async (v) => {
					const date = String(v.date).trim();
					const ok = await run(async () => {
						await (editingDate === "welcome" ? setWelcomeUntil : setLaunchDate)(date || null);
					});
					if (ok) {
						setEditingDate(null);
						reload();
					}
				}}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	floating: { position: "absolute", left: Spacing.md, right: Spacing.md, alignItems: "center" },
	floatingButton: { width: "100%", maxWidth: 420 },
	flush: { paddingVertical: 0, gap: 0 },
	value: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
