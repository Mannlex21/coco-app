import { useNotice } from "@coco/shared/components/StickyFooter";
import { useEffect, useState } from "react";
import {
	View,
	TouchableOpacity,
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
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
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
	const supabase = useSupabaseContext();
	const [day, setDay] = useState<Date | null>(null);
	const [slots, setSlots] = useState<Date[] | null>(null);
	const [slot, setSlot] = useState<Date | null>(null);
	const [error, setError] = useState<string | null>(null);
	const notice = useNotice();

	useEffect(() => {
		if (!day) return;
		let cancelled = false;
		setSlots(null);
		setSlot(null);
		setError(null);
		supabase
			.rpc("service_free_slots", {
				p_business: businessId,
				p_day: dayKey(day),
				p_duration: durationMinutes,
			})
			.then(({ data, error: rpcError }) => {
				if (cancelled) return;
				if (rpcError) return setError("No se pudieron cargar los horarios.");
				setSlots(((data ?? []) as unknown as string[]).map((s) => new Date(s)));
			});
		return () => {
			cancelled = true;
		};
	}, [day, businessId, durationMinutes, supabase]);

	return (
		<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title ?? "Elige fecha y hora"}</Text>
			<ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
				<MonthCalendar
					selected={day}
					onSelect={setDay}
					minDate={new Date()}
					maxDate={addDays(new Date(), 60)}
				/>
				{day && (
					<>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
							Horarios libres · {formatLongDate(day)}
						</Text>
						{slots === null && !error && <ActivityIndicator color={accent} />}
						{error && <Text style={{ color: colors.error }}>{error}</Text>}
						{slots?.length === 0 && (
							<Text style={{ color: colors.textSecondaryLight }}>
								No hay horarios libres ese día. Prueba con otra fecha.
							</Text>
						)}
						<View style={styles.slots}>
							{slots?.map((s) => {
								const active = slot?.getTime() === s.getTime();
								return (
									<TouchableOpacity
										key={s.toISOString()}
										style={[
											styles.slot,
											{ borderColor: colors.borderLight, backgroundColor: colors.backgroundLight },
											active && { backgroundColor: accent, borderColor: accent },
										]}
										onPress={() => setSlot(s)}
										disabled={loading}
									>
										<Text style={{ color: active ? colors.textOnPrimary : colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
											{formatTimeIn(s, timezone)}
										</Text>
									</TouchableOpacity>
								);
							})}
						</View>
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
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	slots: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
	slot: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1 },
});
