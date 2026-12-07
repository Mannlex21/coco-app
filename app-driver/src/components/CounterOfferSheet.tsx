import { useEffect, useState } from "react";
import {
	Modal,
	View,
	TouchableOpacity,
	StyleSheet,
	KeyboardAvoidingView,
	Platform,
} from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { formatMoney } from "@/utils/orderUi";
import { parseAmount } from "@/utils/money";

interface Props {
	visible: boolean;
	proposedFee: number; // tarifa que propuso el cliente
	minFee: number; // mínimo que fija la plataforma para este tipo de mandado
	onCancel: () => void;
	onSubmit: (amount: number) => void;
}

/** Hoja para proponer otra tarifa en un mandado. */
export const CounterOfferSheet = ({
	visible,
	proposedFee,
	minFee,
	onCancel,
	onSubmit,
}: Props) => {
	const { colors } = useTheme();
	const [text, setText] = useState("");

	useEffect(() => {
		if (visible) setText("");
	}, [visible]);

	const amount = parseAmount(text);
	const valid = Number.isFinite(amount) && amount >= minFee && amount !== proposedFee;
	const hint = !text.trim()
		? `El cliente propone ${formatMoney(proposedFee)}. Mínimo permitido: ${formatMoney(minFee)}.`
		: !Number.isFinite(amount)
			? "Escribe un monto válido."
			: amount < minFee
				? `La tarifa mínima es ${formatMoney(minFee)}.`
				: amount === proposedFee
					? "Es la misma tarifa del cliente: acepta el mandado."
					: "El cliente verá tu propuesta y decidirá.";

	return (
		<Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
			<KeyboardAvoidingView
				style={[styles.backdrop, { backgroundColor: colors.scrim }]}
				behavior={Platform.OS === "ios" ? "padding" : undefined}
			>
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
						Contraofertar tarifa
					</Text>
					<TextInput
						value={text}
						onChangeText={setText}
						placeholder="Tu tarifa (MXN)"
						placeholderTextColor={colors.textSecondaryLight}
						keyboardType="decimal-pad"
						autoFocus
						style={[
							styles.input,
							{ color: colors.textPrimaryLight, borderColor: colors.borderLight },
						]}
					/>
					<Text
						style={{
							color: text.trim() && !valid ? colors.error : colors.textSecondaryLight,
							fontSize: FontSize.sm,
						}}
					>
						{hint}
					</Text>
					<View style={styles.actions}>
						<TouchableOpacity style={styles.action} onPress={onCancel}>
							<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.semibold }}>
								Cancelar
							</Text>
						</TouchableOpacity>
						<TouchableOpacity
							style={[styles.action, { opacity: valid ? 1 : 0.4 }]}
							disabled={!valid}
							onPress={() => onSubmit(amount)}
						>
							<Text style={{ color: colors.driverBg, fontWeight: FontWeight.bold }}>
								Enviar propuesta
							</Text>
						</TouchableOpacity>
					</View>
				</View>
			</KeyboardAvoidingView>
		</Modal>
	);
};

const styles = StyleSheet.create({
	backdrop: { flex: 1, justifyContent: "flex-end" },
	sheet: {
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	input: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		fontSize: FontSize.lg,
	},
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: Spacing.lg, paddingTop: Spacing.sm },
	action: { padding: Spacing.sm },
});
