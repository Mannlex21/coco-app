import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { InputField } from "@coco/shared/components/InputField";
import { MenuCard, MenuRow } from "@coco/shared/components/MenuKit";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { ToggleField } from "@coco/shared/components/ToggleField";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAdQuery } from "@coco/shared/hooks/supabase/useAds";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useToast } from "@coco/shared/providers/ToastContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { parseAmount } from "@coco/shared/utils/numberInput";
import { Card, Figures, Line, Note, Waiting } from "./AdParts";
import { money } from "./format";

interface Summary {
	active: boolean;
	budget: number;
	price: number;
	minBudget: number;
	balance: number;
	views: number;
	clicks: number;
	spent: number;
	orders: number;
	sold: number;
}

/** Destacar mi negocio: presupuesto semanal y resultados. Se paga por clic con el saldo para anuncios. */
export const AdCampaignScreen = ({ navigation }: any) => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const { showToast } = useToast();
	const validation = useFormErrors();
	const business = useAppStore((s) => s.activeBusiness);
	const summary = useAdQuery<Summary>("ad_campaign_summary", business ? { p_business: business.id } : null);
	// null = sin tocar: se muestra lo guardado.
	const [active, setActive] = useState<boolean | null>(null);
	const [budget, setBudget] = useState<string | null>(null);
	const [error, setError] = useState<string>();
	const [saving, setSaving] = useState(false);

	const data = summary.data;
	const on = active ?? data?.active ?? false;
	const text = budget ?? (data?.budget ? String(data.budget) : "");
	const amount = parseAmount(text || "0");

	const save = async () => {
		if (!business || !data) return;
		const min = Math.max(data.minBudget, data.price);
		const found = on && !(amount >= min) ? { budget: `El mínimo por semana es ${money(min)}` } : {};
		setError(found.budget);
		if (!validation.report(found)) return;
		setSaving(true);
		const { error } = await supabase.rpc("ad_campaign_save", { p_business: business.id, p_active: on, p_budget: Number.isNaN(amount) ? 0 : amount });
		setSaving(false);
		if (error) return validation.notice.show("error", friendlyMessage(error.message, "No se pudo guardar. Inténtalo de nuevo."));
		showToast("Guardado");
		navigation.goBack();
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader step title="Destacar mi negocio" subtitle={business?.name} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{!data ? (
				<Waiting failed={summary.error} onRetry={summary.reload} />
			) : (
				<>
					<FormScrollView ref={validation.scrollRef as any} contentContainerStyle={styles.content}>
						<ToggleField
							label="Destacar mi negocio"
							value={on}
							onValueChange={setActive}
							disabled={saving}
							activeDescription="Te turnas los primeros lugares de Inicio y búsqueda, como «Patrocinado»."
							inactiveDescription="Tu negocio sale en la lista normal."
						/>
						{on && (
							<View ref={validation.field("budget")} collapsable={false}>
								<InputField money label="Presupuesto por semana" showLabel placeholder="150" value={text} maxLength={8} error={error} editable={!saving} onChangeText={setBudget} />
							</View>
						)}
						<Card>
							<Line label="Precio por clic" value={money(data.price)} />
							{on && amount > 0 && <Line label="Te alcanza para" value={`hasta ${Math.floor(amount / data.price)} clics`} />}
							<Note>
								Solo pagas cuando un cliente abre tu negocio desde el anuncio. Se descuenta de tu saldo y se detiene al llegar a tu
								tope de la semana o si te quedas sin saldo.
							</Note>
							{on && data.balance < data.price && <Note warning>Sin saldo tu negocio no sale destacado.</Note>}
						</Card>
						<MenuCard>
							<MenuRow
								last
								title="Saldo para anuncios"
								leading={<Ionicons name="cash-outline" size={22} color={colors.textSecondaryLight} />}
								right={<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{money(data.balance)}</Text>}
								onPress={() => navigation.navigate("AdSaldo")}
							/>
						</MenuCard>
						{(data.active || data.views > 0) && (
							<Card>
								<Line label="Esta semana" value={`${money(data.spent)} de ${money(data.budget)}`} />
								<View style={[styles.track, { backgroundColor: colors.borderLight }]}>
									<View style={[styles.fill, { backgroundColor: colors.textPrimaryLight, width: `${data.budget ? Math.min(100, (data.spent / data.budget) * 100) : 0}%` }]} />
								</View>
								<Figures
									items={[
										["Vistas", data.views],
										["Clics", data.clicks],
										["Pedidos", data.orders],
										["Gastado", money(data.spent)],
										["Vendido", money(data.sold)],
										["Por pedido", data.orders ? money(data.spent / data.orders) : "—"],
									]}
								/>
								<Note>Cuenta como pedido del anuncio el que llega hasta 24 horas después del clic.</Note>
							</Card>
						)}
					</FormScrollView>
					<StickyFooter notice={validation.notice} bar>
						<PrimaryButton title="Guardar" loading={saving} onPress={save} />
					</StickyFooter>
				</>
			)}
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 20 },
	track: { height: 8, borderRadius: 4, overflow: "hidden" },
	fill: { height: 8 },
});
