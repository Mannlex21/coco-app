import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsOwner } from "@coco/shared/hooks/useStaffAccess";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

type Offer = { percent: number; ends_at: string | null };

/** Aviso al dueño de su periodo gratis o descuento vigente en la comisión de Coco. */
export const FeeOfferBanner = ({ refreshKey }: { refreshKey?: number }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const isOwner = useIsOwner();
	const [offer, setOffer] = useState<(Offer & { businessId: string }) | null>(null);

	useEffect(() => {
		if (!businessId || !isOwner) return;
		let alive = true;
		supabase.rpc("business_fee_offer", { p_business: businessId }).then(({ data }) => {
			const row = (data as Offer[] | null)?.[0];
			if (alive) setOffer(row ? { ...row, businessId } : null);
		});
		return () => {
			alive = false;
		};
	}, [supabase, businessId, isOwner, refreshKey]);

	if (!isOwner || !offer || offer.businessId !== businessId) return null;

	const until = offer.ends_at
		? new Date(offer.ends_at).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })
		: null;

	return (
		<View style={[styles.banner, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]} accessibilityRole="summary">
			<Ionicons name="pricetag-outline" size={22} color={colors.success} />
			<View style={styles.text}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
					{offer.percent === 100 ? "Sin comisión de Coco" : `${offer.percent} % de descuento en la comisión`}
				</Text>
				<Text style={[styles.sub, { color: colors.textSecondaryLight }]}>
					{until ? `Hasta el ${until}` : "Hasta la apertura y tus primeros meses"}
				</Text>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	banner: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.md,
		marginBottom: Spacing.md,
		borderRadius: BorderRadius.lg,
		borderWidth: StyleSheet.hairlineWidth,
	},
	text: { flex: 1 },
	title: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	sub: { fontSize: FontSize.sm },
});
