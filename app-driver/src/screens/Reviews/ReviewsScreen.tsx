import { useCallback, useEffect, useState } from "react";
import { RefreshControl, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { ScreenHeader } from "@coco/shared/components";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ReviewListScroll } from "@coco/shared/components/ReviewsSection";
import { Spacing } from "@coco/shared/config/theme";
import type { BusinessReview, ReviewSummary } from "@coco/shared/hooks/supabase/useBusinessReviews";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";

const NO_SUMMARY: ReviewSummary = { average: 0, total: 0, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };

/** Calificaciones que recibió el repartidor. Anónimas: la base no le entrega quién escribió. */
export const ReviewsScreen = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const navigation = useNavigation();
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
			reviews: rows.map((r) => ({
				id: r.id,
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
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Calificaciones" onBack={() => navigation.goBack()} />
			<ReviewListScroll
				reviews={data?.reviews ?? []}
				summary={data?.summary ?? NO_SUMMARY}
				loading={!data && !error}
				error={error}
				onChanged={load}
				contentContainerStyle={{ padding: Spacing.lg, paddingBottom: insets.bottom + Spacing.xl }}
				refreshControl={<RefreshControl refreshing={false} onRefresh={load} colors={[colors.driverBg]} />}
			/>
		</View>
	);
};
