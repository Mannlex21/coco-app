import React, { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import {
	FontSize,
	Spacing,
	FontWeight,
	BorderRadius,
} from "@coco/shared/config/theme";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { countOf } from "@coco/shared/utils/plural";

export const RatingsCard = () => {
	const { colors } = useTheme();
	const { activeBusiness } = useBusiness();
	const navigation = useNavigation<any>();
	const rating = activeBusiness?.rating ?? 0;
	const supabase = useSupabaseContext();
	const [totalOrders, setTotalOrders] = useState(0);
	const businessId = activeBusiness?.id;
	useEffect(() => {
		if (!businessId) return;
		void supabase
			.from("orders")
			.select("id", { count: "exact", head: true })
			.eq("business_id", businessId)
			.eq("status", "delivered")
			.then(({ count }) => setTotalOrders(count ?? 0));
	}, [supabase, businessId]);

	return (
		<TouchableOpacity
			activeOpacity={0.8}
			onPress={() => navigation.navigate("Reviews")}
			style={[
				styles.moduleContainer,
				{
					backgroundColor: colors.surfaceLight,
					borderColor: colors.borderLight,
				},
			]}
		>
			<Text
				style={[
					styles.sectionTitle,
					{ color: colors.textPrimaryLight },
				]}
			>
				Calificación
			</Text>
			<View style={styles.ratingHeader}>
				<Text
					style={[
						styles.ratingHero,
						{ color: colors.textPrimaryLight },
					]}
				>
					{rating > 0 ? rating.toFixed(1) : "—"}
				</Text>
				<View style={styles.starsWrapper}>
					<View style={styles.starsRow}>
						{[1, 2, 3, 4, 5].map((s) => (
							<Ionicons
								key={s}
								name={
									s <= Math.round(rating)
										? "star"
										: "star-outline"
								}
								size={14}
								color={colors.textPrimaryLight}
							/>
						))}
					</View>
					<Text
						style={[
							styles.ratingCount,
							{ color: colors.textSecondaryLight },
						]}
					>
						{countOf(totalOrders, "pedido entregado", "pedidos entregados")}
					</Text>
				</View>
			</View>
			<View style={styles.seeAll}>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>Ver comentarios</Text>
				<Ionicons name="chevron-forward" size={16} color={colors.textSecondaryLight} />
			</View>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	moduleContainer: {
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		marginBottom: Spacing.md,
		borderWidth: 1,
	},
	sectionTitle: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.md,
	},
	ratingHeader: {
		flexDirection: "row",
		alignItems: "center",
		marginBottom: Spacing.md,
	},
	ratingHero: {
		fontSize: FontSize.xxl * 1.5,
		fontWeight: FontWeight.black,
		marginRight: Spacing.md,
	},
	starsWrapper: {
		justifyContent: "center",
	},
	starsRow: {
		flexDirection: "row",
		marginBottom: 4,
	},
	ratingCount: {
		fontSize: FontSize.xs,
	},
	seeAll: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 2 },
	reviewBox: {
		borderRadius: BorderRadius.sm,
		padding: Spacing.md,
		marginTop: Spacing.xs,
	},
	reviewText: {
		fontSize: FontSize.sm,
		fontStyle: "italic",
		lineHeight: 18,
	},
	reviewAuthor: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.medium,
		marginTop: Spacing.sm,
		textAlign: "right",
	},
});
