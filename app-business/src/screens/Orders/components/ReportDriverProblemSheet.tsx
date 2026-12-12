import { useState } from "react";
import { ScrollView, View, TouchableOpacity, StyleSheet } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { multilineHeight } from "@coco/shared/components/InputField";
import { Text, TextInput } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

export type TransitProblemKind =
	| "unreachable"
	| "not_delivered"
	| "too_late"
	| "other";
export type TransitProblemAction = "release" | "cancel";

const KINDS: { id: TransitProblemKind; label: string }[] = [
	{ id: "unreachable", label: "El repartidor no responde" },
	{ id: "not_delivered", label: "El repartidor no entregó el pedido" },
	{ id: "too_late", label: "El repartidor tardó demasiado" },
	{ id: "other", label: "Otro problema" },
];

interface Props {
	visible: boolean;
	/** Qué puede hacer quien reporta: liberar requiere asignar, cancelar requiere cancelar pedidos. */
	canRelease: boolean;
	canCancel: boolean;
	loading?: boolean;
	onClose: () => void;
	onConfirm: (
		kind: TransitProblemKind,
		action: TransitProblemAction,
		note: string,
	) => void;
}

/** Hoja para reportar que un repartidor no entregó un pedido en camino y liberarlo o cancelarlo. */
export const ReportDriverProblemSheet = ({
	visible,
	canRelease,
	canCancel,
	loading,
	onClose,
	onConfirm,
}: Props) => {
	const { colors } = useTheme();
	const [kind, setKind] = useState<TransitProblemKind | null>(null);
	const [action, setAction] = useState<TransitProblemAction | null>(null);
	const [note, setNote] = useState("");

	const actions: { id: TransitProblemAction; label: string; hint: string }[] = [
		...(canRelease
			? [
					{
						id: "release" as const,
						label: "Liberar el pedido",
						hint: "Vuelve a «Aceptado» sin repartidor para enviarlo de nuevo.",
					},
				]
			: []),
		...(canCancel
			? [
					{
						id: "cancel" as const,
						label: "Cancelar el pedido",
						hint: "Se cancela y el cliente recibe el aviso.",
					},
				]
			: []),
	];
	const noteRequired = kind === "other";
	const canConfirm =
		kind !== null &&
		action !== null &&
		(!noteRequired || note.trim().length > 0);

	const close = () => {
		setKind(null);
		setAction(null);
		setNote("");
		onClose();
	};

	const choice = (
		id: string,
		label: string,
		selected: boolean,
		onPress: () => void,
		hint?: string,
	) => (
		<TouchableOpacity
			key={id}
			onPress={onPress}
			style={[
				styles.option,
				{
					borderColor: selected ? colors.businessBg : colors.borderLight,
					backgroundColor: selected
						? colors.businessLight
						: colors.backgroundLight,
				},
			]}
		>
			<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }}>
				{label}
			</Text>
			{hint ? (
				<Text
					style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}
				>
					{hint}
				</Text>
			) : null}
		</TouchableOpacity>
	);

	return (
		<AnimatedModal visible={visible} onRequestClose={close} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
					Reportar un problema
				</Text>
				<ScrollView
					style={styles.body}
					contentContainerStyle={styles.bodyContent}
					keyboardShouldPersistTaps="handled"
				>
					<Text style={[styles.section, { color: colors.textSecondaryLight }]}>
						¿QUÉ PASÓ?
					</Text>
					{KINDS.map((k) =>
						choice(k.id, k.label, k.id === kind, () => setKind(k.id)),
					)}
					<Text style={[styles.section, { color: colors.textSecondaryLight }]}>
						¿QUÉ HACEMOS CON EL PEDIDO?
					</Text>
					{actions.map((a) =>
						choice(a.id, a.label, a.id === action, () => setAction(a.id), a.hint),
					)}
					{kind !== null && (
						<TextInput
							value={note}
							onChangeText={setNote}
							placeholder={
								noteRequired
									? "Cuéntanos qué pasó (obligatorio)"
									: "Detalles (opcional)"
							}
							placeholderTextColor={colors.textSecondaryLight}
							maxLength={200}
							multiline
							style={[
								styles.input,
								{
									color: colors.textPrimaryLight,
									borderColor: colors.borderLight,
								},
							]}
						/>
					)}
				</ScrollView>
				<SheetActions
					onCancel={close}
					confirmTitle="Reportar"
					disabled={!canConfirm}
					loading={loading}
					danger={action === "cancel"}
					onConfirm={() => {
						if (!kind || !action) return;
						const result = [kind, action, note.trim()] as const;
						setKind(null);
						setAction(null);
						setNote("");
						onConfirm(...result);
					}}
				/>
			</View>
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		flexShrink: 1,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm },
	title: {
		fontSize: FontSize.lg,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.xs,
	},
	section: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.bold,
		letterSpacing: 0.8,
		marginTop: Spacing.xs,
	},
	option: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
		gap: 2,
	},
	input: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm,
		minHeight: multilineHeight(3),
		textAlignVertical: "top",
	},
});
