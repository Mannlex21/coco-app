import { useNotice } from "@coco/shared/components/StickyFooter";
import { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
	ActivityIndicator,
	ScrollView,
	useWindowDimensions,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { MonthCalendar } from "@coco/shared/components/MonthCalendar";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { WheelSelectField } from "@coco/shared/components/WheelSelectField";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { addDays, dayKey, formatLongDate, formatTimeIn } from "@coco/shared/utils/calendar";

interface Props {
	visible: boolean;
	businessId: string;
	timezone: string;
	/** Lo que dura la cita; los horarios libres ya la descuentan. */
	durationMinutes?: number;
	title?: string;
	confirmLabel?: string;
	loading?: boolean;
	onClose: () => void;
	onPick: (date: Date) => void;
}

/** Horas libres de un día; `null` mientras cargan. */
export const useFreeSlots = (businessId: string, day: Date | null, durationMinutes?: number) => {
	const supabase = useSupabaseContext();
	const key = day ? `${businessId}|${dayKey(day)}|${durationMinutes}` : null;
	const [result, setResult] = useState<{ key: string; slots: Date[] | null }>();

	useEffect(() => {
		if (!key) return;
		let cancelled = false;
		const [business, date] = key.split("|");
		supabase
			.rpc("service_free_slots", { p_business: business, p_day: date, p_duration: durationMinutes })
			.then(({ data, error }) => {
				if (!cancelled) setResult({ key, slots: error ? null : ((data ?? []) as unknown as string[]).map((s) => new Date(s)) });
			});
		return () => {
			cancelled = true;
		};
	}, [key, durationMinutes, supabase]);

	// Lo cargado de otro día o duración no cuenta.
	const current = result?.key === key ? result : undefined;
	return { slots: current?.slots ?? null, failed: !!current && current.slots === null };
};

/** Elige el día en un calendario y luego una hora libre del negocio (horario, duración y cupo). */
export const ServiceSlotPicker = (props: Props) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse, así la selección se reinicia sola. */}
		<Sheet {...props} />
	</AnimatedModal>
);

const Sheet = ({ businessId, timezone, durationMinutes, title, confirmLabel, loading, onClose, onPick }: Props) => {
	const { colors } = useTheme();
	// Crece con su contenido hasta este alto; solo entonces se desplaza por dentro.
	const maxSheetHeight = useWindowDimensions().height * 0.90;
	const accent = useRoleColor();
	const [day, setDay] = useState<Date | null>(null);
	const [slot, setSlot] = useState<Date | null>(null);
	const { slots, failed } = useFreeSlots(businessId, day, durationMinutes);
	const notice = useNotice();

	return (
		<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title ?? "Elige fecha y hora"}</Text>
			<ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
				<MonthCalendar
					selected={day}
					onSelect={(d) => {
						setDay(d);
						setSlot(null);
					}}
					minDate={new Date()}
					maxDate={addDays(new Date(), 60)}
				/>
				{day && (
					<>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Horarios libres · {formatLongDate(day)}
						</Text>
						{slots === null && !failed && <ActivityIndicator color={accent} />}
						{failed && <Text style={{ color: colors.error }}>No se pudieron cargar los horarios.</Text>}
						{slots?.length === 0 && (
							<Text style={{ color: colors.textSecondaryLight }}>
								No hay horarios libres ese día. Prueba con otra fecha.
							</Text>
						)}
						{!!slots?.length && (
							<WheelSelectField
								title="Elige la hora"
								placeholder="Elegir hora"
								options={(slots ?? []).map((s) => ({ value: s.toISOString(), label: formatTimeIn(s, timezone) }))}
								value={slot?.toISOString()}
								onChange={(v) => setSlot(new Date(v))}
								disabled={loading}
							/>
						)}
					</>
				)}
			</ScrollView>
			<SheetActions
				notice={notice}
				onCancel={onClose}
				confirmTitle={confirmLabel ?? "Confirmar"}
				loading={loading}
				onConfirm={() => (slot ? onPick(slot) : notice.show("error", day ? "Elige la hora" : "Elige el día y la hora"))}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { flexShrink: 1, padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
