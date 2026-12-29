import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
	InputField,
	NumberStepper,
	SecondaryButton,
} from "@coco/shared/components";
import { useFreeSlots } from "@coco/shared/components/ServiceSlotPicker";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { WheelSelectField } from "@coco/shared/components/WheelSelectField";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities/Business";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { addDays, formatLongDate, formatTimeIn, todayIn } from "@coco/shared/utils/calendar";
import { formatAppointment } from "@/screens/Orders/orderUi";

export interface Block {
	id: string;
	startsAt: Date;
	minutes: number;
	note: string | null;
}

/** Apartados del negocio. `refreshing` cambia al jalar para actualizar. */
export const useServiceBlocks = (businessId: string | undefined, refreshing: boolean) => {
	const supabase = useSupabaseContext();
	const [loaded, setLoaded] = useState<{ businessId: string; blocks: Block[] }>();

	const reload = useCallback(async () => {
		if (!businessId) return;
		const { data, error } = await supabase
			.from("service_blocks")
			.select("id, starts_at, duration_minutes, note")
			.eq("business_id", businessId)
			// Un año hacia atrás: el calendario también marca los días que ya pasaron.
			.gte("starts_at", new Date(Date.now() - 365 * 86_400_000).toISOString())
			.order("starts_at");
		if (!error)
			setLoaded({
				businessId,
				blocks: data.map((b) => ({ id: b.id, startsAt: new Date(b.starts_at), minutes: b.duration_minutes, note: b.note })),
			});
	}, [supabase, businessId]);

	useEffect(() => {
		reload();
	}, [reload, refreshing]);

	// Al cambiar de negocio no enseña los apartados del anterior.
	return { blocks: loaded && loaded.businessId === businessId ? loaded.blocks : [], reload };
};

interface ButtonProps {
	business: Business;
	timezone: string;
	/** Día elegido en el calendario. */
	day: Date;
	/** Vuelve a leer los apartados. */
	reload: () => void;
}

const useFail = () => {
	const { showDialog } = useDialog();
	return useCallback((message: string) => showDialog({ title: "No se pudo", message, intent: "error" }), [showDialog]);
};

/** «Apartar horario» para una cita hecha fuera de la app. No se dibuja en días que ya no se pueden apartar. */
export const BlockButton = ({ business, timezone, day, reload }: ButtonProps) => {
	const canEdit = usePermission("orders_respond");
	const fail = useFail();
	const [open, setOpen] = useState(false);
	// Solo se aparta de hoy a 60 días (lo mismo que exige la base).
	const today = todayIn(timezone);
	if (!canEdit || day < today || day > addDays(today, 60)) return null;

	return (
		<View>
			<SecondaryButton title="Apartar horario" onPress={() => setOpen(true)} />
			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				{/* Se desmonta al cerrar: cada apartado empieza en limpio. */}
				<BlockSheet
					business={business}
					timezone={timezone}
					day={day}
					onClose={() => setOpen(false)}
					onDone={(error) => {
						setOpen(false);
						if (error) return fail(error);
						reload();
					}}
				/>
			</AnimatedModal>
		</View>
	);
};

/** Horarios apartados, con el botón para liberarlos. */
export const BlockList = ({ blocks, timezone, reload }: { blocks: Block[]; timezone: string; reload: () => void }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const canEdit = usePermission("orders_respond");
	const fail = useFail();

	const remove = (block: Block) =>
		showDialog({
			title: "Liberar horario",
			message: `${formatAppointment(block.startsAt, timezone)} volverá a ofrecerse a los clientes.`,
			intent: "warning",
			type: "options",
			confirmText: "Liberar",
			onConfirm: () =>
				void supabase.rpc("unblock_service_time", { p_id: block.id }).then(({ error }) => {
					if (error) return fail(error.message);
					reload();
				}),
		});

	if (blocks.length === 0) return null;

	return (
		<View style={styles.wrap}>
			{blocks.map((b) => (
				<View key={b.id} style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
					<View style={styles.info}>
						<Text style={[styles.when, { color: colors.textPrimaryLight }]}>{formatAppointment(b.startsAt, timezone)}</Text>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Apartado por fuera · {b.minutes} min{b.note ? ` · ${b.note}` : ""}
						</Text>
					</View>
					{canEdit && (
						<TouchableOpacity accessibilityRole="button" accessibilityLabel="Liberar horario" hitSlop={8} onPress={() => remove(b)}>
							<Ionicons name="trash-outline" size={20} color={colors.error} />
						</TouchableOpacity>
					)}
				</View>
			))}
		</View>
	);
};

/** Nota, duración y hora del apartado para el día elegido. */
const BlockSheet = ({ business, timezone, day, onClose, onDone }: Omit<ButtonProps, "reload"> & { onClose: () => void; onDone: (error?: string) => void }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const notice = useNotice();
	const maxHeight = useWindowDimensions().height * 0.9;
	const [note, setNote] = useState("");
	const [turns, setTurns] = useState(1);
	const [time, setTime] = useState<string>();
	const [saving, setSaving] = useState(false);
	const duration = turns * business.serviceSlotMinutes;
	const { slots, failed } = useFreeSlots(business.id, day, duration);
	const options = (slots ?? []).map((s) => ({ value: s.toISOString(), label: formatTimeIn(s, timezone) }));
	// Una hora que dejó de estar libre al cambiar día o duración ya no cuenta.
	const chosen = options.some((o) => o.value === time) ? time : undefined;

	const save = async () => {
		if (!chosen) return notice.show("error", "Elige la hora");
		setSaving(true);
		const { error } = await supabase.rpc("block_service_time", {
			p_business: business.id,
			p_at: chosen,
			p_duration: duration,
			p_note: note,
		});
		onDone(error?.message);
	};

	return (
		<View style={[styles.sheet, { maxHeight, backgroundColor: colors.surfaceLight }]}>
			<FormSection title="Apartar horario" subtitle={formatLongDate(day)} />
			<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				<InputField value={note} onChangeText={setNote} placeholder="Cliente o nota (opcional)" maxLength={100} flush />
				<NumberStepper
					// Sin su margen propio: el espacio entre campos lo pone la hoja, igual para todos.
					style={styles.noMargin}
					label="Turnos que ocupa"
					description={`${duration} minutos`}
					value={turns}
					min={1}
					max={Math.max(1, Math.floor(480 / business.serviceSlotMinutes))}
					onChange={setTurns}
				/>
				{failed ? (
					<Text style={{ color: colors.error }}>No se pudieron cargar los horarios.</Text>
				) : slots?.length === 0 ? (
					<Text style={{ color: colors.textSecondaryLight }}>No hay horarios libres ese día.</Text>
				) : (
					<WheelSelectField
						title="Elige la hora"
						placeholder={slots === null ? "Cargando horarios…" : "Elegir hora"}
						disabled={slots === null}
						options={options}
						value={time}
						onChange={setTime}
					/>
				)}
			</ScrollView>
			<SheetActions notice={notice} onCancel={onClose} confirmTitle="Apartar" loading={saving} onConfirm={save} />
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
	card: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, padding: Spacing.md, borderRadius: BorderRadius.lg, borderWidth: 1 },
	info: { flex: 1, gap: 4 },
	when: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	body: { flexShrink: 1 },
	bodyContent: { gap: Spacing.md },
	noMargin: { marginTop: 0 },
	sheet: { flexShrink: 1, padding: Spacing.lg, gap: Spacing.md, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
});
