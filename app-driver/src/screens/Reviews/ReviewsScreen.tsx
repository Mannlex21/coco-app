import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ReviewList } from "@coco/shared/components/ReviewsSection";
import { Text } from "@coco/shared/components/Typography";
import { Spacing } from "@coco/shared/config/theme";
import type { BusinessReview, ReviewSummary } from "@coco/shared/hooks/supabase/useBusinessReviews";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";

/** Calificaciones que recibió el repartidor. Anónimas: la base no le entrega quién escribió. */
export const ReviewsScreen = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const [data, setData] = useState<{ reviews: BusinessReview[]; summary: ReviewSummary } | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		const { data: rows, error: failure } = await supabase.rpc("driver_reviews", { p_limit: 50 });
		if (failure) return setError(failure.message);
		setError(null);
		const first = rows[0];
		const stars = first?.stars ?? [];
		setData({
			summary: {
				average: Number(first?.average ?? 0),
				total: first?.total ?? 0,
				stars: { 1: stars[0] ?? 0, 2: stars[1] ?? 0, 3: stars[2] ?? 0, 4: stars[3] ?? 0, 5: stars[4] ?? 0 },
			},
			reviews: rows.map((r, i) => ({
				id: String(i),
				rating: r.rating,
				title: null,
				comment: r.comment,
				reviewer: "",
				// Fecha sin hora: se lee como local para que no retroceda un día.
				createdAt: new Date(`${r.created_on}T12:00:00`),
			})),
		});
	}, [supabase]);

	useEffect(() => {
		load();
	}, [load]);

	return (
		<ScrollView
			style={{ flex: 1, backgroundColor: colors.backgroundLight }}
			contentContainerStyle={{ padding: Spacing.lg, paddingBottom: insets.bottom + Spacing.xl }}
			refreshControl={<RefreshControl refreshing={false} onRefresh={load} colors={[colors.driverBg]} />}
		>
			{error ? (
				<Text style={{ color: colors.error }}>No se pudieron cargar las calificaciones.</Text>
			) : data ? (
				<ReviewList reviews={data.reviews} summary={data.summary} />
			) : (
				<ActivityIndicator color={colors.driverBg} />
			)}
		</ScrollView>
	);
};
