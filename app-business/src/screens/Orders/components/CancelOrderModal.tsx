import { useState } from "react";
import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { AnimatedModal, PrimaryButton } from "@coco/shared/components";
import { CANCEL_REASONS } from "@/screens/Orders/orderUi";

interface CancelOrderModalProps {
	visible: boolean;
	title: string;
	loading: boolean;
	onClose: () => void;
	onConfirm: (reason: string) => void;
}

export const CancelOrderModal = ({
	visible,
	title,
	loading,
	onClose,
	onConfirm,
}: CancelOrderModalProps) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse, así el motivo se reinicia solo. */}
		<CancelSheet
			title={title}
			loading={loading}
			onClose={onClose}
			onConfirm={onConfirm}
		/>
	</AnimatedModal>
);

const CancelSheet = ({
	title,
	loading,
	onClose,
	onConfirm,
}: Omit<CancelOrderModalProps, "visible">) => {
	const { colors } = useTheme();
	const [reason, setReason] = useState("");

	return (
		<>
			<View
				style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}
			>
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					{title}
				</Text>
				<Text
					style={[styles.hint, { color: colors.textSecondaryLight }]}
				>
					El cliente verá el motivo. Elige uno o escríbelo.
				</Text>

				<View style={styles.chips}>
					{CANCEL_REASONS.map((item) => {
						const selected = reason === item;
						return (
							<TouchableOpacity
								key={item}
								onPress={() => setReason(item)}
								activeOpacity={0.8}
								style={[
									styles.chip,
									{
										backgroundColor: selected
											? colors.businessBg
											: colors.inputBg,
									},
								]}
							>
								<Text
									style={{
										fontSize: FontSize.sm,
										color: selected
											? colors.textOnPrimary
											: colors.textPrimaryLight,
									}}
								>
									{item}
								</Text>
							</TouchableOpacity>
						);
					})}
				</View>

				<TextInput
					value={reason}
					onChangeText={setReason}
					placeholder="Motivo"
					placeholderTextColor={colors.textSecondaryLight}
					maxLength={200}
					style={[
						styles.input,
						{
							backgroundColor: colors.inputBg,
							color: colors.textPrimaryLight,
						},
					]}
				/>

				<PrimaryButton
					title="Confirmar cancelación"
					onPress={() => onConfirm(reason)}
					loading={loading}
					disabled={reason.trim().length === 0}
					style={{ backgroundColor: colors.error }}
				/>
				<TouchableOpacity onPress={onClose} style={styles.dismiss}>
					<Text style={{ color: colors.textSecondaryLight }}>
						Volver
					</Text>
				</TouchableOpacity>
			</View>
		</>
	);
};

const styles = StyleSheet.create({
	sheet: {
		padding: Spacing.lg,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		gap: Spacing.sm + 2,
	},
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	hint: { fontSize: FontSize.sm },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	chip: {
		paddingHorizontal: Spacing.md - 2,
		paddingVertical: Spacing.sm,
		borderRadius: BorderRadius.md,
	},
	input: {
		borderRadius: BorderRadius.md,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm + 4,
		fontSize: FontSize.md,
	},
	dismiss: { alignItems: "center", paddingVertical: Spacing.sm },
});
