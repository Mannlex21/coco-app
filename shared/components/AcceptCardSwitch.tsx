import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { useAppStore } from "@coco/shared/hooks/useAppStore";

/** Aceptar pagos con tarjeta es opcional: quien la acepta paga la comisión. Sin `businessId` es el repartidor. */
export const AcceptCardSwitch = ({ businessId }: { businessId?: string }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const userId = useAppStore((s) => s.user?.id);
	const [value, setValue] = useState<boolean | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let current = true;
		setValue(null);
		const query = businessId
			? supabase.from("businesses").select("accepts_card").eq("id", businessId).maybeSingle()
			: supabase.from("driver_payment_info").select("accepts_card").eq("driver_id", userId!).maybeSingle();
		query.then(({ data, error }) => {
			if (current && !error) setValue(!!data?.accepts_card);
		});
		return () => {
			current = false;
		};
	}, [supabase, businessId, userId]);

	const change = async (next: boolean) => {
		setBusy(true);
		const { error } = businessId
			? await supabase.from("businesses").update({ accepts_card: next }).eq("id", businessId)
			: await supabase.from("driver_payment_info").upsert({ driver_id: userId!, accepts_card: next });
		setBusy(false);
		if (error) return showDialog({ title: "No se pudo guardar", message: "Inténtalo de nuevo.", intent: "error" });
		setValue(next);
	};

	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<View style={styles.info}>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
					Acepto pagos con tarjeta
				</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					{businessId
						? "La comisión de Mercado Pago de cada venta con tarjeta se descuenta de tu abono. En ventas chicas pesa más."
						: "Te ofrecemos mandados pagados con tarjeta. La comisión de Mercado Pago se descuenta de tu tarifa."}
				</Text>
			</View>
			<AppSwitch
				accessibilityLabel="Acepto pagos con tarjeta"
				value={!!value}
				disabled={value === null || busy}
				onValueChange={change}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	card: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
	info: { flex: 1, gap: 2 },
});
