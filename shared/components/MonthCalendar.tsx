import { useState } from "react";
import {
	View,
	TouchableOpacity,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import {
	MONTHS_ES,
	WEEKDAYS_ES,
	dayKey,
	monthGrid,
	startOfDay,
} from "@coco/shared/utils/calendar";

interface Props {
	selected?: Date | null;
	onSelect: (date: Date) => void;
	/** Días ("AAAA-MM-DD") que llevan un punto, por ejemplo los que tienen citas. */
	marked?: Set<string>;
	minDate?: Date;
	maxDate?: Date;
}

/** Calendario de un mes con navegación, selección de día y puntos en días marcados. */
export const MonthCalendar = ({ selected, onSelect, marked, minDate, maxDate }: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const [view, setView] = useState(() => {
		const base = selected ?? new Date();
		return { year: base.getFullYear(), month: base.getMonth() };
	});
	const today = dayKey(new Date());
	const selectedKey = selected ? dayKey(selected) : null;
	const min = minDate ? startOfDay(minDate).getTime() : -Infinity;
	const max = maxDate ? startOfDay(maxDate).getTime() : Infinity;

	const move = (delta: number) =>
		setView((v) => {
			const d = new Date(v.year, v.month + delta, 1);
			return { year: d.getFullYear(), month: d.getMonth() };
		});

	return (
		<View>
			<View style={styles.header}>
				<TouchableOpacity onPress={() => move(-1)} hitSlop={10} accessibilityLabel="Mes anterior">
					<Ionicons name="chevron-back" size={22} color={colors.textPrimaryLight} />
				</TouchableOpacity>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
					{MONTHS_ES[view.month]} {view.year}
				</Text>
				<TouchableOpacity onPress={() => move(1)} hitSlop={10} accessibilityLabel="Mes siguiente">
					<Ionicons name="chevron-forward" size={22} color={colors.textPrimaryLight} />
				</TouchableOpacity>
			</View>
			<View style={styles.week}>
				{WEEKDAYS_ES.map((d, i) => (
					<Text key={i} style={[styles.weekday, { color: colors.textSecondaryLight }]}>
						{d}
					</Text>
				))}
			</View>
			{monthGrid(view.year, view.month).map((week, wi) => (
				<View key={wi} style={styles.week}>
					{week.map((date, di) => {
						if (!date) return <View key={di} style={styles.cell} />;
						const key = dayKey(date);
						const time = date.getTime();
						const disabled = time < min || time > max;
						const isSelected = key === selectedKey;
						return (
							<TouchableOpacity
								key={di}
								style={styles.cell}
								disabled={disabled}
								onPress={() => onSelect(date)}
								activeOpacity={0.7}
							>
								<View
									style={[
										styles.day,
										key === today && { borderWidth: 1, borderColor: accent },
										isSelected && { backgroundColor: accent, borderColor: accent },
									]}
								>
									<Text
										style={{
											color: isSelected
												? colors.textOnPrimary
												: disabled
													? colors.borderLight
													: colors.textPrimaryLight,
											fontWeight: isSelected ? FontWeight.bold : FontWeight.regular,
										}}
									>
										{date.getDate()}
									</Text>
								</View>
								<View
									style={[
										styles.dot,
										{ backgroundColor: marked?.has(key) ? accent : undefined },
									]}
								/>
							</TouchableOpacity>
						);
					})}
				</View>
			))}
		</View>
	);
};

const styles = StyleSheet.create({
	header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: Spacing.sm },
	title: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	week: { flexDirection: "row" },
	weekday: { flex: 1, textAlign: "center", fontSize: FontSize.xs, fontWeight: FontWeight.semibold, paddingVertical: 4 },
	cell: { flex: 1, alignItems: "center", paddingVertical: 2 },
	day: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
	dot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
});
