import { useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import {
	AnimatedModal,
	InputField,
	PrimaryButton,
} from "@coco/shared/components";

interface Props {
	visible: boolean;
	current: Date | undefined;
	loading: boolean;
	onClose: () => void;
	onConfirm: (date: Date) => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

// "DD/MM/AAAA" y "HH:MM" en la hora del dispositivo; null si no son válidos.
const parseDateTime = (date: string, time: string): Date | null => {
	const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date.trim());
	const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
	if (!d || !t) return null;
	const [day, month, year, hour, minute] = [d[1], d[2], d[3], t[1], t[2]].map(Number);
	const result = new Date(year, month - 1, day, hour, minute);
	const valid =
		result.getFullYear() === year &&
		result.getMonth() === month - 1 &&
		result.getDate() === day &&
		hour < 24 &&
		minute < 60;
	return valid ? result : null;
};

export const RescheduleModal = (props: Props) => (
	<AnimatedModal visible={props.visible} onRequestClose={props.onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse, así los campos se reinician solos. */}
		<Sheet {...props} />
	</AnimatedModal>
);

const Sheet = ({ current, loading, onClose, onConfirm }: Props) => {
	const { colors } = useTheme();
	const [date, setDate] = useState(
		current
			? `${pad(current.getDate())}/${pad(current.getMonth() + 1)}/${current.getFullYear()}`
			: "",
	);
	const [time, setTime] = useState(
		current ? `${pad(current.getHours())}:${pad(current.getMinutes())}` : "",
	);
	const parsed = parseDateTime(date, time);
	const invalid = !!(date || time) && !parsed;

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
				Reprogramar cita
			</Text>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				Se avisará al cliente de la nueva fecha. Debe caer dentro de tu horario de atención.
			</Text>
			<InputField
				label="Fecha (DD/MM/AAAA)"
				placeholder="15/12/2026"
				value={date}
				keyboardType="numbers-and-punctuation"
				onChangeText={setDate}
				editable={!loading}
				showLabel
			/>
			<InputField
				label="Hora (HH:MM, 24 h)"
				placeholder="16:30"
				value={time}
				keyboardType="numbers-and-punctuation"
				onChangeText={setTime}
				editable={!loading}
				showLabel
			/>
			{invalid && (
				<Text style={{ color: colors.error, fontSize: FontSize.sm }}>
					Revisa la fecha y la hora.
				</Text>
			)}
			<PrimaryButton
				title="Guardar nueva fecha"
				disabled={!parsed}
				loading={loading}
				onPress={() => parsed && onConfirm(parsed)}
			/>
			<Text
				onPress={onClose}
				style={{
					color: colors.textSecondaryLight,
					textAlign: "center",
					fontWeight: FontWeight.semibold,
					padding: Spacing.sm,
				}}
			>
				Cancelar
			</Text>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
