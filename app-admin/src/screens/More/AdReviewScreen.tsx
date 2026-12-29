import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AdBanner } from "@coco/shared/components/AdBanner";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listAdBanners, reviewAdBanner, type AdToReview } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Body, Card, Empty, ErrorState, InfoLine, Loading, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";

const CHECKS = [
	"El texto se lee sobre la imagen",
	"Sin códigos QR, ligas ni botones pintados",
	"La oferta dice cuánto y hasta cuándo",
	"Nada de alcohol ni productos regulados",
];

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString("es-MX", { day: "numeric", month: "short" });

const Review = ({ ad, busy, onApprove, onReject }: { ad: AdToReview; busy: boolean; onApprove: () => void; onReject: () => void }) => {
	const { colors } = useTheme();
	const [checked, setChecked] = useState<string[]>([]);
	return (
		<Card>
			<AdBanner imageUrl={ad.imageUrl} title={ad.title} body={ad.body} cta={ad.cta} />
			<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{ad.businessName}</Text>
			<InfoLine label="Semanas" value={`${ad.weeks} desde el ${day(ad.startsOn)}`} />
			<InfoLine label="La oferta vence" value={day(ad.offerUntil)} />
			<InfoLine label="Saldo apartado" value={`$${ad.total.toFixed(2)}`} />
			<InfoLine label="Zonas" value={ad.zones.join(", ")} />
			<View>
				{CHECKS.map((check) => (
					<OptionRow
						key={check}
						type="check"
						plain
						label={check}
						selected={checked.includes(check)}
						onPress={() => setChecked((now) => (now.includes(check) ? now.filter((c) => c !== check) : [...now, check]))}
					/>
				))}
			</View>
			<ActionBar>
				<ActionButton label="Rechazar" tone="error" disabled={busy} onPress={onReject} />
				<ActionButton label="Aprobar" filled tone="success" disabled={busy || checked.length < CHECKS.length} onPress={onApprove} />
			</ActionBar>
		</Card>
	);
};

export const AdReviewScreen = ({ navigation }: any) => {
	const { busy, run } = useRunAction();
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listAdBanners, []);
	const [rejecting, setRejecting] = useState<string | null>(null);

	const review = async (id: string, approve: boolean, reason?: string) => {
		let expired = false;
		const done = await run(async () => {
			expired = (await reviewAdBanner(id, approve, reason)) === "expired";
		});
		if (!done) return;
		setRejecting(null);
		reload();
		if (expired) await run(async () => {}, "Su semana ya había empezado: venció y el saldo regresó al negocio.");
	};

	return (
		<StackScreen title="Anuncios por revisar" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					{data.length === 0 && <Empty icon="megaphone-outline" title="No hay anuncios por revisar" />}
					{data.map((ad) => (
						<Review key={ad.id} ad={ad} busy={busy} onApprove={() => review(ad.id, true)} onReject={() => setRejecting(ad.id)} />
					))}
				</Body>
			)}
			<FormModal
				visible={!!rejecting}
				title="Rechazar anuncio"
				message="El negocio lee el motivo y su saldo regresa."
				confirmText="Rechazar"
				loading={busy}
				fields={[{ key: "reason", label: "Motivo", type: "text", required: true, maxLength: 120 }]}
				onSubmit={(values) => review(rejecting!, false, String(values.reason).trim())}
				onClose={() => setRejecting(null)}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	name: { fontSize: FontSize.lg, fontWeight: "700", marginTop: Spacing.xs },
});
