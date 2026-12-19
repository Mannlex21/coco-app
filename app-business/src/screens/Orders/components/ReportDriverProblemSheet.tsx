import { OptionRow } from "@coco/shared/components/OptionRow";
import { InputField } from "@coco/shared/components/InputField";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import { ScrollView, View, StyleSheet  } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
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
	const form = useFormErrors();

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
	const { errorOf, validate } = form.check({
		kind: kind === null && "Elige qué pasó",
		action: action === null && "Elige qué hacer con el pedido",
		note: noteRequired && !note.trim() && "Cuéntanos qué pasó",
	});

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
		<OptionRow key={id} type="radio" label={label} hint={hint} selected={selected} onPress={onPress} />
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
					<FieldError flush message={errorOf("kind")} />
					<Text style={[styles.section, { color: colors.textSecondaryLight }]}>
						¿QUÉ HACEMOS CON EL PEDIDO?
					</Text>
					{actions.map((a) =>
						choice(a.id, a.label, a.id === action, () => setAction(a.id), a.hint),
					)}
					<FieldError flush message={errorOf("action")} />
					{kind !== null && (
						<View>
							<InputField
								value={note}
								onChangeText={setNote}
								placeholder={
									noteRequired
										? "Cuéntanos qué pasó (obligatorio)"
										: "Detalles (opcional)"
								}
								maxLength={200}
								multiline
								flush
								lines={3}
								error={errorOf("note")}
							/>
						</View>
					)}
				</ScrollView>
				<SheetActions notice={form.notice}
					onCancel={close}
					confirmTitle="Reportar"
					loading={loading}
					danger={action === "cancel"}
					onConfirm={() => {
						if (!validate() || !kind || !action) return;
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
});
