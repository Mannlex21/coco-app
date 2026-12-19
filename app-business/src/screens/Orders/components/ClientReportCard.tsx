import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import { View, Image, TouchableOpacity, StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import type { Order } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { InputField, PrimaryButton } from "@coco/shared/components";

const MAX_EVIDENCE = 5;
const MIN_REASON = 10;

interface Props {
	order: Order;
	loading: boolean;
	/** Sube las capturas y registra el reporte. Lanza si falla. */
	onReport: (reason: string, evidenceUris: string[]) => Promise<void>;
}

const STATUS_TEXT: Record<string, string> = {
	open: "Tu reporte está en revisión. Te avisaremos cuando la plataforma lo resuelva.",
	upheld: "Tu reporte procedió: la plataforma tomó medidas con el cliente.",
	dismissed: "La plataforma revisó tu reporte y no pudo comprobar la falta.",
};

/** Cita sin apartado a la que el cliente no asistió: el negocio lo reporta con capturas para que el admin lo sancione. */
export const ClientReportCard = ({ order, loading, onReport }: Props) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const [status, setStatus] = useState<string | null | undefined>(undefined);
	const [open, setOpen] = useState(false);
	const [reason, setReason] = useState("");
	const [uris, setUris] = useState<string[]>([]);
	const [errors, setErrors] = useState<{ reason?: string; evidence?: string }>({});
	const [busy, setBusy] = useState(false);
	const form = useFormErrors();

	useEffect(() => {
		supabase
			.from("client_reports")
			.select("status")
			.eq("order_id", order.id)
			.maybeSingle()
			.then(({ data }) => setStatus(data?.status ?? null));
	}, [supabase, order.id]);

	if (status === undefined) return null;

	const pick = async () => {
		const picked = await ImagePicker.launchImageLibraryAsync({
			mediaTypes: ["images"],
			quality: 0.7,
			allowsMultipleSelection: true,
			selectionLimit: MAX_EVIDENCE - uris.length,
		});
		if (picked.canceled) return;
		setUris((prev) => [...prev, ...picked.assets.map((a) => a.uri)].slice(0, MAX_EVIDENCE));
		setErrors((e) => ({ ...e, evidence: undefined }));
	};

	const submit = async () => {
		const found: typeof errors = {};
		if (reason.trim().length < MIN_REASON) found.reason = `Cuenta qué pasó (mínimo ${MIN_REASON} letras)`;
		if (uris.length === 0) found.evidence = "Adjunta al menos una captura";
		setErrors(found);
		if (!form.report(found)) return;
		setBusy(true);
		try {
			await onReport(reason, uris);
			setStatus("open");
		} catch (err: any) {
			form.notice.show("error", err?.message ?? "No se pudo enviar el reporte. Inténtalo de nuevo.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<Text style={[styles.title, { color: colors.textSecondaryLight }]}>REPORTAR AL CLIENTE</Text>
			{status ? (
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm }}>{STATUS_TEXT[status]}</Text>
			) : !open ? (
				<>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Esta cita no tenía apartado. Si el cliente no llegó ni avisó, repórtalo con capturas como
						evidencia: la plataforma revisará el caso y podrá darle una advertencia o suspender su cuenta.
					</Text>
					<PrimaryButton title="Reportar inasistencia" onPress={() => setOpen(true)} />
				</>
			) : (
				<>
					<InputField
						label="¿Qué pasó?"
						placeholder="Ej. No llegó, no contestó llamadas ni mensajes"
						value={reason}
						onChangeText={(v) => {
							setReason(v);
							setErrors((e) => ({ ...e, reason: undefined }));
						}}
						multiline
						maxLength={500}
						error={errors.reason}
						editable={!busy}
					/>
					<View style={styles.thumbs}>
						{uris.map((u) => (
							<View key={u}>
								<Image source={{ uri: u }} style={styles.thumb} />
								<TouchableOpacity
									style={[styles.remove, { backgroundColor: colors.error }]}
									onPress={() => setUris((prev) => prev.filter((x) => x !== u))}
									hitSlop={8}
									accessibilityLabel="Quitar captura"
								>
									<Ionicons name="close" size={14} color="#fff" />
								</TouchableOpacity>
							</View>
						))}
						{uris.length < MAX_EVIDENCE && (
							<TouchableOpacity
								style={[styles.add, { borderColor: colors.borderLight }]}
								onPress={pick}
								disabled={busy}
								activeOpacity={0.7}
							>
								<Ionicons name="add" size={22} color={colors.textPrimaryLight} />
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>
									Captura {uris.length}/{MAX_EVIDENCE}
								</Text>
							</TouchableOpacity>
						)}
					</View>
					<FieldError flush message={errors.evidence} />
					<BottomNotice notice={form.notice} />
					<PrimaryButton title="Enviar reporte" loading={busy || loading} onPress={submit} />
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.sm },
	title: { fontSize: FontSize.xs, fontWeight: FontWeight.bold, letterSpacing: 0.5 },
	thumbs: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	thumb: { width: 72, height: 72, borderRadius: 8 },
	remove: { position: "absolute", top: -6, right: -6, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
	add: { width: 72, height: 72, borderRadius: 8, borderWidth: 1, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
});
