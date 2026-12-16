import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import type { WeeklySchedule } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { InputField, ToggleField } from "@coco/shared/components";
import { WEEK_DAYS } from "@coco/shared/utils/weeklySchedule";
import { formatTimeInput, isValidTime } from "@/screens/Profile/utils/time";

const DEFAULT_SCHEDULE: WeeklySchedule = {
	days: [1, 2, 3, 4, 5],
	start: "09:00",
	end: "17:00",
};

// Un horario es guardable si tiene días y horas válidas y distintas.
export const isScheduleValid = (schedule: WeeklySchedule | null) =>
	schedule === null ||
	(schedule.days.length > 0 &&
		isValidTime(schedule.start) &&
		isValidTime(schedule.end) &&
		schedule.start !== schedule.end);

interface Props {
	label: string;
	activeDescription: string;
	inactiveDescription: string;
	value: WeeklySchedule | null; // null = sin horario fijo
	onChange: (value: WeeklySchedule | null) => void;
}

// Interruptor "horario fijo" + días de la semana + hora de entrada y salida.
export const WeeklyScheduleField = ({
	label,
	activeDescription,
	inactiveDescription,
	value,
	onChange,
}: Props) => {
	const { colors } = useTheme();
	const keys = useFormKeys();

	const toggleDay = (day: number) => {
		if (!value) return;
		const days = value.days.includes(day)
			? value.days.filter((d) => d !== day)
			: [...value.days, day];
		onChange({ ...value, days });
	};

	return (
		<View>
			<ToggleField
				label={label}
				value={value !== null}
				onValueChange={(on) => onChange(on ? DEFAULT_SCHEDULE : null)}
				activeDescription={activeDescription}
				inactiveDescription={inactiveDescription}
			/>

			{value && (
				<View style={styles.schedule}>
					<View style={styles.days}>
						{WEEK_DAYS.map((d) => {
							const on = value.days.includes(d.value);
							return (
								<TouchableOpacity
									key={d.value}
									onPress={() => toggleDay(d.value)}
									activeOpacity={0.7}
									style={[
										styles.day,
										{
											backgroundColor: on
												? colors.businessBg
												: colors.inputBg,
											borderColor: on
												? colors.businessBg
												: colors.borderLight,
										},
									]}
								>
									<Text
										style={[
											styles.dayText,
											{
												color: on
													? colors.textOnPrimary
													: colors.textSecondaryLight,
											},
										]}
									>
										{d.label}
									</Text>
								</TouchableOpacity>
							);
						})}
					</View>
					<View style={styles.times}>
						<View style={styles.time}>
							<InputField
								label="Entrada"
								value={value.start}
								onChangeText={(t) =>
									onChange({
										...value,
										start: formatTimeInput(t),
									})
								}
								placeholder="09:00"
								keyboardType="number-pad"
								maxLength={5}
								{...keys.next(0)}
							/>
						</View>
						<View style={styles.time}>
							<InputField
								label="Salida"
								value={value.end}
								onChangeText={(t) =>
									onChange({
										...value,
										end: formatTimeInput(t),
									})
								}
								placeholder="17:00"
								keyboardType="number-pad"
								maxLength={5}
								{...keys.last(1)}
							/>
						</View>
					</View>
					<Text
						style={[
							styles.hint,
							{ color: colors.textSecondaryLight },
						]}
					>
						Formato 24 horas. Si la salida es menor que la entrada,
						cruza la medianoche. Se usa la zona horaria de tu
						negocio (Horarios de atención).
					</Text>
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	schedule: { marginTop: Spacing.lg },
	days: { flexDirection: "row", justifyContent: "space-between" },
	day: {
		width: 42,
		height: 42,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		alignItems: "center",
		justifyContent: "center",
	},
	dayText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	times: { flexDirection: "row", gap: Spacing.md, marginTop: Spacing.sm },
	time: { flex: 1 },
	hint: { fontSize: FontSize.sm, marginTop: Spacing.sm },
});
