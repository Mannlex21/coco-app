import { useNotice } from "@coco/shared/components/StickyFooter";
import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { MonthCalendar } from "@coco/shared/components/MonthCalendar";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { OpeningDay } from "@coco/shared/core/entities/Business";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { addDays, formatLongDate, formatTimeIn, zonedDayStart } from "@coco/shared/utils/calendar";
import { scheduleSlots } from "@coco/shared/utils/scheduleSlots";

interface Props {
	visible: boolean;
	openingHours: OpeningDay[];
	timezone: string;
	/** Anticipación mínima del encargo. */
	leadHours: number;
	onClose: () => void;
	onPick: (date: Date) => void;
}

/** Fecha y hora de un encargo: un día del calendario y una hora dentro del horario del negocio. */
export const SchedulePicker = (props: Props) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose} variant="sheet">
		<Sheet {...props} />
	</AnimatedModal>
);

const Sheet = ({ openingHours, timezone, leadHours, onClose, onPick }: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const maxHeight = useWindowDimensions().height * 0.9;
	const [day, setDay] = useState<Date | null>(null);
	const [slot, setSlot] = useState<Date | null>(null);
	const notice = useNotice();
	// Unos minutos de colchón: entre elegir y confirmar pasa tiempo y la base exige la anticipación completa.
	const earliest = new Date(Date.now() + leadHours * 3_600_000 + 10 * 60_000);
	// El calendario entrega una fecha local: se toma su día calendario y se ubica en la zona del negocio.
	const slots = day
		? scheduleSlots(openingHours, zonedDayStart(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12), timezone), day.getDay(), earliest)
		: [];

	return (
		<View style={[styles.sheet, { maxHeight, backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>¿Para cuándo lo quieres?</Text>
			<ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
				<MonthCalendar
					selected={day}
					onSelect={(d) => {
						setDay(d);
						setSlot(null);
					}}
					minDate={earliest}
					maxDate={addDays(new Date(), 59)}
				/>
				{day && (
					<>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{formatLongDate(day)}</Text>
						{slots.length === 0 && <Text style={{ color: colors.textSecondaryLight }}>No hay horas ese día. Prueba con otro.</Text>}
						<View style={styles.slots}>
							{slots.map((s) => {
								const active = slot?.getTime() === s.getTime();
								return (
									<TouchableOpacity
										key={s.toISOString()}
										style={[styles.slot, { borderColor: active ? accent : colors.borderLight, backgroundColor: active ? accent : colors.backgroundLight }]}
										onPress={() => setSlot(s)}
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
			<SheetActions onCancel={onClose} confirmTitle="Confirmar" notice={notice} onConfirm={() => (slot ? onPick(slot) : notice.show("error", day ? "Elige la hora" : "Elige el día y la hora"))} />
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	slots: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	slot: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: BorderRadius.md, borderWidth: 1 },
});
