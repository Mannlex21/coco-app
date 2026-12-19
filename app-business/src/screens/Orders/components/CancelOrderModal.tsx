import { Chip } from "@coco/shared/components/Chip";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import {
	ScrollView,
	View,
	StyleSheet,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { AnimatedModal, InputField, SheetActions } from "@coco/shared/components";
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
	const form = useFormErrors();
	const { errorOf, validate } = form.check({ reason: !reason.trim() && "Elige o escribe el motivo" });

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

				{/* Con el teclado abierto la hoja se encoge y esto se desplaza; los botones siguen visibles. */}
				<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				<View style={styles.chips}>
					{CANCEL_REASONS.map((item) => {
						const selected = reason === item;
						return (
							<Chip key={item} label={item} active={selected} onPress={() => setReason(item)} />
						);
					})}
				</View>

				<InputField
					label="Motivo"
					showLabel={false}
					value={reason}
					onChangeText={setReason}
					placeholder="Motivo"
					maxLength={200}
					multiline
					lines={4}
					error={errorOf("reason")}
				/>
				</ScrollView>

				<SheetActions notice={form.notice}
					cancelTitle="Volver"
					onCancel={onClose}
					confirmTitle="Confirmar cancelación"
					onConfirm={() => validate() && onConfirm(reason)}
					loading={loading}
					danger
				/>
			</View>
		</>
	);
};

const styles = StyleSheet.create({
	sheet: {
		flexShrink: 1,
		padding: Spacing.lg,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		gap: Spacing.sm + 2,
	},
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	hint: { fontSize: FontSize.sm },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm + 2 },
});
