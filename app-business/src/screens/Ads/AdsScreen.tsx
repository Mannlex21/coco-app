import { ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MenuCard, MenuRow } from "@coco/shared/components/MenuKit";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { StickyFooter, useNotice } from "@coco/shared/components/StickyFooter";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAdQuery } from "@coco/shared/hooks/supabase/useAds";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { Card, Figures, Note, Waiting } from "./AdParts";
import { money, shortDay } from "./format";

export interface AdBannerRow {
	id: string;
	title: string;
	createdAt: string;
	startsOn: string;
	endsOn: string;
	total: number;
	rejectReason: string | null;
	state: "review" | "scheduled" | "active" | "finished" | "rejected" | "expired" | "cancelled";
	views: number;
	taps: number;
	orders: number;
}

const STATE = {
	review: ["En revisión", "warning"],
	scheduled: ["Aprobado", "success"],
	active: ["Activo", "success"],
	finished: ["Terminado", "textSecondaryLight"],
	rejected: ["Rechazado", "error"],
	expired: ["Venció", "textSecondaryLight"],
	cancelled: ["Cancelado", "error"],
} as const;

const detail = (b: AdBannerRow) => {
	const dates = `Del ${shortDay(b.startsOn)} al ${shortDay(b.endsOn)}`;
	if (b.state === "review") return `Saldría ${dates.toLowerCase()} · ${money(b.total)} apartados`;
	if (b.state === "rejected") return `${b.rejectReason ?? "No se aprobó."} Tu saldo regresó.`;
	if (b.state === "cancelled") return b.rejectReason ?? "Se canceló.";
	if (b.state === "expired") return "No se aprobó antes de empezar. Tu saldo regresó.";
	return dates;
};

/** Anuncios del negocio activo (solo el dueño): saldo, destacar y banners. */
export const AdsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const notice = useNotice();
	const business = useAppStore((s) => s.activeBusiness);
	const args = business ? { p_business: business.id } : null;
	const banners = useAdQuery<AdBannerRow[]>("ad_my_banners", args);
	const campaign = useAdQuery<{ active: boolean; balance: number }>("ad_campaign_summary", args);
	const icon = (name: React.ComponentProps<typeof Ionicons>["name"]) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;
	const value = (text: string) => <Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{text}</Text>;

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader step title="Anuncios" subtitle={business?.name} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{!banners.data || !campaign.data ? (
				<Waiting
					failed={banners.error || campaign.error}
					onRetry={() => {
						banners.reload();
						campaign.reload();
					}}
				/>
			) : (
				<>
					<ScrollView contentContainerStyle={styles.content}>
						<MenuCard>
							<MenuRow title="Saldo para anuncios" leading={icon("cash-outline")} right={value(money(campaign.data.balance))} onPress={() => navigation.navigate("AdSaldo")} />
							<MenuRow
								last
								title="Destacar mi negocio"
								subtitle={campaign.data.active ? "Activo" : "Apagado"}
								leading={icon("trending-up-outline")}
								onPress={() => navigation.navigate("AdCampaign")}
							/>
						</MenuCard>
						<FormSection title="Banner en el Inicio">
							{banners.data.length === 0 && <Note>Todavía no has enviado ningún anuncio.</Note>}
							{banners.data.map((b) => (
								<Card key={b.id}>
									<View style={styles.row}>
										<Text numberOfLines={2} style={[styles.title, { color: colors.textPrimaryLight }]}>{b.title}</Text>
										<Text style={[styles.state, { color: colors[STATE[b.state][1]] }]}>{STATE[b.state][0]}</Text>
									</View>
									<Note>{detail(b)}</Note>
									{(b.state === "active" || b.state === "finished") && (
										<Figures items={[["Vistas", b.views], ["Toques", b.taps], ["Pedidos", b.orders]]} />
									)}
								</Card>
							))}
						</FormSection>
					</ScrollView>
					<StickyFooter notice={notice} bar>
						<PrimaryButton title="Nuevo anuncio" onPress={() => navigation.navigate("AdNew")} />
					</StickyFooter>
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md },
	row: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.sm },
	title: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	state: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
});
