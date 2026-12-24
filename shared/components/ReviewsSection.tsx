import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View, type ScrollViewProps } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "../config/theme";
import { useBusinessReviews, type BusinessReview, type ReviewSummary } from "../hooks/supabase/useBusinessReviews";
import { useTheme } from "../hooks/useTheme";
import { countOf } from "../utils/plural";
import { useDialog } from "../providers/DialogContext";
import { useSupabaseContext } from "../providers/SupabaseContext";
import { ChoiceSheet } from "./ChoiceSheet";
import { AnimatedModal } from "./AnimatedModal";
import { SecondaryButton } from "./SecondaryButton";
import { useAppStore } from "../hooks/useAppStore";

const REASONS = ["Lenguaje ofensivo o de odio", "Contenido sexual o violento", "Datos personales", "Spam o engaño", "Otro"].map(
	(label) => ({ id: label, label }),
);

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

type ScrollProps = Omit<ScrollViewProps, "children" | "stickyHeaderIndices"> & {
	/** Lo que va antes de las calificaciones y se desplaza con ellas. */
	above?: React.ReactNode;
};

/** Scroll de las calificaciones de un negocio: el resumen se queda fijo arriba y las reseñas siguen pasando. */
export const ReviewsScroll = ({ businessId, ...props }: ScrollProps & { businessId: string | undefined }) => {
	const { reviews, summary, loading, error, reload } = useBusinessReviews(businessId);
	return (
		<ReviewListScroll
			{...props}
			reviews={reviews}
			summary={summary}
			onChanged={reload}
			loading={loading}
			error={error}
		/>
	);
};

/** Resumen y lista, sin saber de dónde vienen (negocio o repartidor). Sin `reviewer` la reseña es anónima. */
export const ReviewListScroll = ({
	reviews,
	summary,
	onChanged,
	loading,
	error,
	above,
	...props
}: ScrollProps & {
	loading?: boolean;
	error?: string | null;
	reviews: BusinessReview[];
	summary: ReviewSummary;
	/** Tras reportar o bloquear: la base ya no entrega esas reseñas. */
	onChanged: () => void;
}) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const userId = useAppStore((state) => state.user?.id);
	const [reporting, setReporting] = useState<string | null>(null);
	/** Reseña con la hoja de «Reportar / Bloquear» abierta. */
	const [menu, setMenu] = useState<string | null>(null);
	/** Las que escribió esta cuenta: no llevan bandera. */
	const [mine, setMine] = useState<string[]>([]);

	useEffect(() => {
		if (!userId || !reviews.length) return;
		let current = true;
		supabase
			.from("order_reviews")
			.select("id")
			.eq("client_id", userId)
			.in("id", reviews.map((r) => r.id))
			.then(({ data, error: failure }) => {
				if (failure) console.error("Error buscando mis reseñas:", failure);
				// `id` llegó en la migración 18500 y los tipos generados aún no la traen.
				else if (current) setMine((data as unknown as { id: string }[]).map((r) => r.id));
			});
		return () => {
			current = false;
		};
	}, [supabase, userId, reviews]);

	const moderate = async (call: PromiseLike<{ error: { message: string } | null }>, done: string) => {
		const { error } = await call;
		if (error) return showDialog({ title: "No se pudo", message: error.message, intent: "error" });
		showDialog({ title: "Listo", message: done, intent: "success" });
		onChanged();
	};

	const report = (reason: string, note: string) => {
		const id = reporting!;
		setReporting(null);
		moderate(
			supabase.rpc("report_review", { p_review_id: id, p_reason: note ? `${reason}: ${note}` : reason }),
			"Revisaremos la reseña en menos de 24 horas. Ya no la verás.",
		);
	};

	const block = (id: string) =>
		showDialog({
			title: "Bloquear autor",
			message: "Ya no verás ninguna reseña de esta persona. No se puede deshacer.",
			intent: "error",
			type: "options",
			confirmText: "Bloquear",
			onConfirm: () => void moderate(supabase.rpc("block_review_author", { p_review_id: id }), "Autor bloqueado."),
		});
	const ready = !loading && !error && summary.total > 0;

	return (
		<ScrollView {...props} stickyHeaderIndices={ready ? [1] : undefined}>
			<View>{above}</View>
			{ready ? (
				<View style={[styles.summary, { backgroundColor: colors.backgroundLight }]}>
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
			) : loading ? (
				<ActivityIndicator color={colors.textSecondaryLight} style={{ marginVertical: Spacing.lg }} />
			) : (
				<Text style={{ color: error ? colors.error : colors.textSecondaryLight }}>
					{error ? "No se pudieron cargar las calificaciones." : "Aún no hay calificaciones."}
				</Text>
			)}

			<View style={{ gap: Spacing.md }}>
			{ready && reviews.map((r) => (
				<View key={r.id} style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
					<View style={styles.cardTop}>
						<Stars value={r.rating} />
						{!mine.includes(r.id) && (
							<TouchableOpacity
								style={[styles.flag, { backgroundColor: colors.inputBg }]}
								onPress={() => setMenu(r.id)}
								accessibilityRole="button"
								accessibilityLabel="Reportar o bloquear"
								hitSlop={8}
							>
								<Ionicons name="flag-outline" size={16} color={colors.textPrimaryLight} />
							</TouchableOpacity>
						)}
					</View>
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
			<AnimatedModal visible={!!menu} onRequestClose={() => setMenu(null)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<SecondaryButton
						title="Reportar reseña"
						onPress={() => {
							setReporting(menu);
							setMenu(null);
						}}
					/>
					<SecondaryButton
						title="Bloquear autor"
						onPress={() => {
							const id = menu!;
							setMenu(null);
							block(id);
						}}
					/>
					<SecondaryButton title="Cancelar" onPress={() => setMenu(null)} />
				</View>
			</AnimatedModal>
			<ChoiceSheet
				visible={!!reporting}
				title="Reportar reseña"
				choices={REASONS}
				notePlaceholder="Detalles (opcional)"
				confirmLabel="Reportar"
				destructive
				onCancel={() => setReporting(null)}
				onConfirm={report}
			/>
		</ScrollView>
	);
};

const styles = StyleSheet.create({
	stars: { flexDirection: "row", gap: 2 },
	summary: { flexDirection: "row", gap: Spacing.lg, alignItems: "center", paddingVertical: Spacing.md },
	avg: { alignItems: "center", gap: 2 },
	avgValue: { fontSize: 36, fontWeight: FontWeight.bold },
	bars: { flex: 1, gap: 4 },
	barRow: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
	track: { flex: 1, height: 6, borderRadius: 3, overflow: "hidden" },
	fill: { height: 6, borderRadius: 3 },
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.xs },
	title: { fontWeight: FontWeight.bold, fontSize: FontSize.md },
	cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 32 },
	flag: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
});
