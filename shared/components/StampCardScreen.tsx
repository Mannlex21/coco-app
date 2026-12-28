import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { InputField } from "@coco/shared/components/InputField";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { ToggleField } from "@coco/shared/components/ToggleField";
import { NumberStepper } from "@coco/shared/components/NumberStepper";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { SingleSelectField } from "@coco/shared/components/SingleSelectField";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { parseAmount } from "@coco/shared/utils/numberInput";

const EXPIRY = [
	{ value: "3", label: "A los 3 meses sin compras" },
	{ value: "6", label: "A los 6 meses sin compras" },
	{ value: "12", label: "A los 12 meses sin compras" },
	{ value: "0", label: "No vencen" },
];

interface Form {
	active: boolean;
	stamps: number;
	minPurchase: string;
	rewardType: "discount" | "product";
	amount: string;
	productId: string | null;
	expiry: string;
}

const EMPTY: Form = { active: false, stamps: 10, minPurchase: "100", rewardType: "discount", amount: "", productId: null, expiry: "6" };

/**
 * Reglas de la tarjeta de sellos de un negocio. La usan app-negocios (el dueño) y app-admin.
 * Sin `onSaved` se queda en la pantalla y avisa que guardó.
 */
export const StampCardScreen = ({ businessId, businessName, onBack, onSaved }: { businessId: string; businessName?: string; onBack: () => void; onSaved?: () => void }) => {
	const supabase = useSupabaseContext();
	const { colors } = useTheme();
	const validation = useFormErrors();
	const settings = usePlatformSettings("stamp_");
	const [form, setForm] = useState<Form | null>(null);
	const [products, setProducts] = useState<{ value: string; label: string }[]>([]);
	const [stats, setStats] = useState<{ clients: number; redeemed: number } | null>(null);
	const [failed, setFailed] = useState(false);
	const [saving, setSaving] = useState(false);
	const [errors, setErrors] = useState<Partial<Record<"min" | "amount" | "product", string>>>({});

	const load = useCallback(async () => {
		setFailed(false);
		const [card, list, numbers] = await Promise.all([
			supabase.from("stamp_cards").select("*").eq("business_id", businessId).maybeSingle(),
			supabase.from("products").select("id, name").eq("business_id", businessId).order("name"),
			supabase.rpc("stamp_stats", { p_business: businessId }),
		]);
		// Sin leer lo guardado no se muestra el formulario: guardarlo lo pisaría.
		if (card.error || list.error) return setFailed(true);
		const c = card.data;
		setForm(
			c
				? {
						active: c.active,
						stamps: c.stamps,
						minPurchase: String(c.min_purchase),
						rewardType: c.reward_type as Form["rewardType"],
						amount: c.reward_amount > 0 ? String(c.reward_amount) : "",
						productId: c.reward_product_id,
						expiry: String(c.expiry_months),
					}
				: EMPTY,
		);
		setProducts((list.data ?? []).map((p) => ({ value: p.id, label: p.name })));
		if (!numbers.error) setStats(numbers.data as unknown as { clients: number; redeemed: number });
	}, [supabase, businessId]);

	useEffect(() => {
		load();
	}, [load]);

	const set = (patch: Partial<Form>) => {
		setForm((f) => f && { ...f, ...patch });
		setErrors({});
	};

	const min = settings?.stamp_min_stamps ?? 3;
	const max = settings?.stamp_max_stamps ?? 20;

	const save = async () => {
		if (!form) return;
		const minPurchase = parseAmount(form.minPurchase || "0");
		const amount = parseAmount(form.amount || "0");
		const found: typeof errors = {};
		if (form.active) {
			if (Number.isNaN(minPurchase) || minPurchase < 0) found.min = "Escribe un monto válido";
			if (form.rewardType === "discount" && !(amount > 0)) found.amount = "Escribe un monto mayor a 0";
			if (form.rewardType === "product" && !form.productId) found.product = "Elige el producto";
		}
		setErrors(found);
		if (!validation.report(found)) return;
		setSaving(true);
		const { error } = await supabase.from("stamp_cards").upsert({
			business_id: businessId,
			active: form.active,
			stamps: Math.min(Math.max(form.stamps, min), max),
			min_purchase: Number.isNaN(minPurchase) ? 0 : minPurchase,
			reward_type: form.rewardType,
			reward_amount: Number.isNaN(amount) ? 0 : amount,
			reward_product_id: form.productId,
			expiry_months: Number(form.expiry),
		});
		setSaving(false);
		if (error) return validation.notice.show("error", friendlyMessage(error.message, "No se pudo guardar. Inténtalo de nuevo."));
		if (onSaved) onSaved();
		else validation.notice.show("success", "Guardado");
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader step title="Tarjeta de sellos" subtitle={businessName} onBack={onBack} fontSizeTitle={FontSize.xl} />
			{!form ? (
				<View style={styles.center}>
					{failed ? (
						<>
							<Text style={{ color: colors.textSecondaryLight }}>No se pudo cargar la tarjeta.</Text>
							<SecondaryButton title="Reintentar" onPress={load} />
						</>
					) : (
						<ActivityIndicator color={colors.textSecondaryLight} />
					)}
				</View>
			) : (
				<>
					<FormScrollView ref={validation.scrollRef as any} contentContainerStyle={styles.content}>
						{settings?.stamp_enabled === 0 && (
							<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
								La tarjeta de sellos está apagada en toda la plataforma: por ahora no se dan sellos.
							</Text>
						)}
						<ToggleField
							label="Tarjeta de sellos"
							value={form.active}
							onValueChange={(active) => set({ active })}
							disabled={saving}
							activeDescription="Tus clientes ganan un sello por cada compra entregada. El premio lo pagas tú."
							inactiveDescription="No se dan sellos nuevos. Los premios ya ganados se respetan hasta que venzan."
						/>
						{form.active && (
							<>
								<NumberStepper label="Sellos para el premio" value={form.stamps} min={min} max={max} onChange={(stamps) => set({ stamps })} disabled={saving} />
								<View ref={validation.field("min")} collapsable={false}>
									<InputField money label="Compra mínima por sello" showLabel placeholder="100" value={form.minPurchase} maxLength={8} error={errors.min} editable={!saving} onChangeText={(v) => set({ minPurchase: v })} />
								</View>
								<SegmentedChoice
									label="Premio"
									value={form.rewardType}
									options={[
										{ value: "discount", label: "Descuento" },
										{ value: "product", label: "Producto gratis" },
									]}
									onChange={(rewardType) => set({ rewardType })}
									disabled={saving}
								/>
								{form.rewardType === "discount" ? (
									<View ref={validation.field("amount")} collapsable={false}>
										<InputField money label="Descuento del premio" showLabel placeholder="80" value={form.amount} maxLength={8} error={errors.amount} editable={!saving} onChangeText={(v) => set({ amount: v })} />
									</View>
								) : (
									<View ref={validation.field("product")} collapsable={false}>
										<SingleSelectField label="Producto gratis" options={products} value={form.productId} onChange={(productId) => set({ productId })} disabled={saving} error={errors.product ?? null} />
									</View>
								)}
								<SingleSelectField label="Los sellos vencen" options={EXPIRY} value={form.expiry} onChange={(expiry) => set({ expiry })} disabled={saving} />
							</>
						)}
						{stats && (
							<View style={[styles.stats, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
								<Stat label="Clientes con tarjeta" value={stats.clients} />
								<Stat label="Premios canjeados" value={stats.redeemed} />
							</View>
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

const Stat = ({ label, value }: { label: string; value: number }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.stat}>
			<Text style={{ color: colors.textSecondaryLight }}>{label}</Text>
			<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{value}</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	center: { flex: 1, alignItems: "center", justifyContent: "center", gap: Spacing.md, padding: Spacing.lg },
	content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: 20 },
	stats: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
	stat: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.md },
});
