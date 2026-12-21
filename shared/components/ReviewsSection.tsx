import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "../config/theme";
import { useBusinessReviews, type BusinessReview, type ReviewSummary } from "../hooks/supabase/useBusinessReviews";
import { useTheme } from "../hooks/useTheme";
import { countOf } from "../utils/plural";

const Stars = ({ value, size = 14 }: { value: number; size?: number }) => {
	const { colors } = useTheme();
	return (
		<View style={styles.stars}>
			{[1, 2, 3, 4, 5].map((n) => (
				<Ionicons
					key={n}
					name={n <= Math.round(value) ? "star" : "star-outline"}
					size={size}
					color={n <= Math.round(value) ? colors.textPrimaryLight : colors.textSecondaryLight}
				/>
			))}
		</View>
	);
};

const formatDate = (d: Date) => d.toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });

/** Promedio, desglose por estrellas y lista de reseñas de un negocio. Se puede incrustar en un scroll. */
export const ReviewsSection = ({ businessId }: { businessId: string }) => {
	const { colors } = useTheme();
	const { reviews, summary, loading, error } = useBusinessReviews(businessId);

	if (loading) return <ActivityIndicator color={colors.textSecondaryLight} style={{ marginVertical: Spacing.lg }} />;
	if (error) return <Text style={{ color: colors.error }}>No se pudieron cargar las calificaciones.</Text>;
	return <ReviewList reviews={reviews} summary={summary} />;
};

/** Resumen y lista, sin saber de dónde vienen (negocio o repartidor). Sin `reviewer` la reseña es anónima. */
export const ReviewList = ({ reviews, summary }: { reviews: BusinessReview[]; summary: ReviewSummary }) => {
	const { colors } = useTheme();
	if (summary.total === 0) {
		return <Text style={{ color: colors.textSecondaryLight }}>Aún no hay calificaciones.</Text>;
	}

	return (
		<View style={{ gap: Spacing.md }}>
			<View style={styles.summary}>
				<View style={styles.avg}>
					<Text style={[styles.avgValue, { color: colors.textPrimaryLight }]}>{summary.average.toFixed(1)}</Text>
					<Stars value={summary.average} />
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
						{countOf(summary.total, "calificación", "calificaciones")}
					</Text>
				</View>
				<View style={styles.bars}>
					{([5, 4, 3, 2, 1] as const).map((n) => (
						<View key={n} style={styles.barRow}>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs, width: 10 }}>{n}</Text>
							<View style={[styles.track, { backgroundColor: colors.inputBg }]}>
								<View
									style={[
										styles.fill,
										{ backgroundColor: colors.warning, width: `${(summary.stars[n] / summary.total) * 100}%` },
									]}
								/>
							</View>
						</View>
					))}
				</View>
			</View>

			{reviews.map((r) => (
				<View key={r.id} style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
					<Stars value={r.rating} />
					{!!r.title && <Text style={[styles.title, { color: colors.textPrimaryLight }]}>{r.title}</Text>}
					{!!r.comment && <Text style={{ color: colors.textPrimaryLight }}>{r.comment}</Text>}
					{!!r.driverName && (
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
							Repartidor: {r.driverName}{r.driverRating ? ` · ★ ${r.driverRating}` : ""}
						</Text>
					)}
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
						{r.reviewer ? `${r.reviewer} · ` : ""}{formatDate(r.createdAt)}
					</Text>
				</View>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	stars: { flexDirection: "row", gap: 2 },
	summary: { flexDirection: "row", gap: Spacing.lg, alignItems: "center" },
	avg: { alignItems: "center", gap: 2 },
	avgValue: { fontSize: 36, fontWeight: FontWeight.bold },
	bars: { flex: 1, gap: 4 },
	barRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
	track: { flex: 1, height: 6, borderRadius: 3, overflow: "hidden" },
	fill: { height: 6, borderRadius: 3 },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.xs },
	title: { fontWeight: FontWeight.bold, fontSize: FontSize.md },
});
