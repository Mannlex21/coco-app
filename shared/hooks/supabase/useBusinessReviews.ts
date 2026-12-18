import { useCallback, useEffect, useState } from "react";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";

export interface BusinessReview {
	id: string;
	rating: number;
	title: string | null;
	comment: string | null;
	/** Nombre y la inicial del apellido: lo arma la base, no se expone más del cliente. */
	reviewer: string;
	createdAt: Date;
	/** Solo llega al equipo del negocio. */
	driverName?: string | null;
	driverRating?: number | null;
}

export interface ReviewSummary {
	average: number;
	total: number;
	/** Cuántas reseñas hay por número de estrellas (1 a 5). */
	stars: Record<1 | 2 | 3 | 4 | 5, number>;
}

const EMPTY: ReviewSummary = { average: 0, total: 0, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };

/** Reseñas y resumen de calificaciones de un negocio (las más recientes primero). */
export const useBusinessReviews = (businessId: string | undefined) => {
	const supabase = useSupabaseContext();
	const [reviews, setReviews] = useState<BusinessReview[]>([]);
	const [summary, setSummary] = useState<ReviewSummary>(EMPTY);
	const [loading, setLoading] = useState(!!businessId);
	const [error, setError] = useState<string | null>(null);

	const reload = useCallback(async () => {
		if (!businessId) return;
		setLoading(true);
		const [list, sum] = await Promise.all([
			supabase.rpc("business_reviews", { p_business_id: businessId, p_limit: 50 }),
			supabase.rpc("business_review_summary", { p_business_id: businessId }),
		]);
		const failure = list.error ?? sum.error;
		if (failure) {
			setError(friendlyMessage(failure.message));
		} else {
			setError(null);
			setReviews(
				(list.data ?? []).map((r) => ({
					id: r.id,
					rating: r.rating,
					title: r.title,
					comment: r.comment,
					reviewer: r.reviewer,
					driverName: r.driver_name,
					driverRating: r.driver_rating,
					createdAt: new Date(r.created_at),
				})),
			);
			const row = sum.data?.[0];
			if (row) {
				const s = (row.stars ?? {}) as Record<string, number>;
				setSummary({
					average: Number(row.average),
					total: row.total,
					stars: { 1: s["1"] ?? 0, 2: s["2"] ?? 0, 3: s["3"] ?? 0, 4: s["4"] ?? 0, 5: s["5"] ?? 0 },
				});
			}
		}
		setLoading(false);
	}, [supabase, businessId]);

	useEffect(() => {
		reload();
	}, [reload]);

	return { reviews, summary, loading, error, reload };
};
