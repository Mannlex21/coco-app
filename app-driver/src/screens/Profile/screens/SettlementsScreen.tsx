import { useCallback, useEffect, useState } from "react";
import {
	View,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { ScreenHeader } from "@coco/shared/components";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { fetchWeeklySummary, type WeeklySummary } from "@/hooks/driverData";
import { formatMoney } from "@/utils/orderUi";

const STATUS_LABEL: Record<WeeklySummary["status"], string> = {
	open: "En curso",
	due: "Por pagar",
	pending_review: "Comprobante en revisión",
	approved: "Pagado",
	rejected: "Comprobante rechazado",
};

const formatDay = (iso: string) =>
	new Date(`${iso}T12:00:00`).toLocaleDateString("es-MX", { day: "2-digit", month: "short" });

/** Corte semanal de entregas como independiente: fee por entrega y comprobante de pago. */
export const SettlementsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const userId = useAppStore((state) => state.user?.id);
	const [weeks, setWeeks] = useState<WeeklySummary[] | null>(null);
	const [uploading, setUploading] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			setWeeks(await fetchWeeklySummary(supabase));
		} catch {
			showDialog({ title: "Error", message: "No se pudo cargar el corte.", intent: "error" });
			setWeeks([]);
		}
	}, [supabase, showDialog]);

	useEffect(() => {
		load();
	}, [load]);

	const uploadReceipt = async (week: WeeklySummary) => {
		if (!userId) return;
		const picked = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			quality: 0.7,
		});
		if (picked.canceled) return;
		setUploading(week.weekStart);
		try {
			const { url, error } = await new StorageRepository(supabase).uploadImage(
				picked.assets[0].uri,
				"drivers",
				userId,
				["receipts", week.weekStart],
			);
			if (error || !url) throw new Error(error ?? "No se pudo subir la imagen.");
			const { error: rpcError } = await supabase.rpc("submit_settlement", {
				p_week_start: week.weekStart,
				p_receipt_url: url,
			});
			if (rpcError) throw rpcError;
			await load();
		} catch (err: any) {
			showDialog({ title: "No se pudo enviar", message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setUploading(null);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Corte semanal" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md, paddingBottom: insets.bottom + Spacing.xl }}>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					Por cada entrega como independiente se cobra una cuota a la plataforma. Cada semana
					(lunes a domingo) se paga a más tardar 7 días después y se sube el comprobante. Por
					ahora es informativo: los cobros se activan más adelante.
				</Text>
				{weeks === null && <ActivityIndicator color={colors.driverBg} />}
				{weeks?.map((w) => {
					const canPay = (w.status === "due" || w.status === "rejected") && w.deliveries > 0;
					return (
						<View
							key={w.weekStart}
							style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
						>
							<View style={styles.row}>
								<Text style={[styles.strong, { color: colors.textPrimaryLight }]}>
									Semana del {formatDay(w.weekStart)}
								</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
									{STATUS_LABEL[w.status]}
								</Text>
							</View>
							<View style={styles.row}>
								<Text style={{ color: colors.textSecondaryLight }}>
									{w.deliveries} {w.deliveries === 1 ? "entrega" : "entregas"}
								</Text>
								<Text style={[styles.strong, { color: colors.textPrimaryLight }]}>
									{formatMoney(w.feeAmount)}
								</Text>
							</View>
							{w.status !== "open" && w.deliveries > 0 && w.status !== "approved" && (
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
									Pagar antes del {formatDay(w.deadline)}
								</Text>
							)}
							{canPay && (
								<TouchableOpacity
									style={[styles.button, { backgroundColor: colors.driverBg }]}
									disabled={uploading === w.weekStart}
									onPress={() => uploadReceipt(w)}
								>
									<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.bold }}>
										{uploading === w.weekStart ? "Enviando…" : "Subir comprobante"}
									</Text>
								</TouchableOpacity>
							)}
						</View>
					);
				})}
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.xs },
	row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
	strong: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	button: { alignItems: "center", padding: Spacing.sm + 2, borderRadius: BorderRadius.md, marginTop: Spacing.xs },
});
