import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { endPromotion, getLaunchDate, listPromotions, setLaunchDate, type Promotion } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionButton, Body, Card, Empty, ErrorState, Loading, Row, SectionTitle, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { PromotionModal } from "@/components/PromotionModal";

const AUDIENCE = { business: "Todos los negocios", driver: "Todos los repartidores", all: "Negocios y repartidores" };

const day = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });

const load = async () => {
	const [launch, promotions] = await Promise.all([getLaunchDate(), listPromotions()]);
	return { launch, promotions };
};

export const PromotionsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { busy, run } = useRunAction();
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(load, []);
	const [creating, setCreating] = useState(false);
	const [editingDate, setEditingDate] = useState(false);

	const end = (p: Promotion) =>
		showDialog({
			title: "Terminar promoción",
			message: `${p.percent} % para ${p.target_name ?? AUDIENCE[p.audience]}. Deja de aplicar de inmediato.`,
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
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Antes de la apertura no se cobra comisión. Desde ese día, cada negocio y repartidor tiene sus meses gratis
						(el número está en Ajustes).
					</Text>
					<Card style={styles.flush}>
						<Row
							last
							title="Fecha de apertura"
							subtitle={data.launch ?? "Sin fijar: no se cobra comisión"}
							onPress={() => setEditingDate(true)}
						/>
					</Card>

					<SectionTitle>Promociones vigentes</SectionTitle>
					{data.promotions.length === 0 ? (
						<Empty icon="pricetag-outline" title="Sin promociones" />
					) : (
						<Card style={styles.flush}>
							{data.promotions.map((p, i) => (
								<Row
									key={p.id}
									last={i === data.promotions.length - 1}
									title={p.target_name ?? AUDIENCE[p.audience]}
									subtitle={`Hasta el ${day(p.ends_at)}${p.note ? ` · ${p.note}` : ""}`}
									onPress={() => end(p)}
									right={<Text style={[styles.value, { color: colors.textPrimaryLight }]}>{p.percent} %</Text>}
								/>
							))}
						</Card>
					)}
					<ActionButton label="Nueva promoción" onPress={() => setCreating(true)} />
				</Body>
			)}

			<PromotionModal visible={creating} onClose={() => setCreating(false)} onCreated={reload} />
			<FormModal
				visible={editingDate}
				title="Fecha de apertura"
				message="Formato AAAA-MM-DD. Déjalo vacío si aún no abres."
				loading={busy}
				fields={[{ key: "date", type: "text", label: "Fecha", initial: data?.launch ?? "", placeholder: "2027-02-01", maxLength: 10 }]}
				onClose={() => setEditingDate(false)}
				onSubmit={async (v) => {
					const date = String(v.date).trim();
					const ok = await run(async () => {
						if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Escribe la fecha como AAAA-MM-DD.");
						await setLaunchDate(date || null);
					});
					if (ok) {
						setEditingDate(false);
						reload();
					}
				}}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	flush: { paddingVertical: 0, gap: 0 },
	value: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
