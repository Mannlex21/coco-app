import { SelectionMark } from "@coco/shared/components/OptionRow";
import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import {
	View,
	useWindowDimensions,
	StyleSheet,
	TouchableOpacity,
	ActivityIndicator,
	ScrollView,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AnimatedModal } from "@coco/shared/components";
import { SheetActions } from "@coco/shared/components/SheetActions";
import type { OwnDriver } from "@coco/shared/hooks/supabase/useOrders";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

/** Valor de la opción «el que tenga menos pedidos en curso». */
export const LEAST_BUSY = "least-busy";

interface AssignDriverModalProps {
	visible: boolean;
	loadDrivers: () => Promise<OwnDriver[]>;
	loading?: boolean;
	onClose: () => void;
	/** Id del repartidor elegido, o LEAST_BUSY para asignarlo al que tenga menos pedidos en curso. */
	onAssign: (choice: string) => void;
}

export const AssignDriverModal = ({
	visible,
	loadDrivers,
	loading,
	onClose,
	onAssign,
}: AssignDriverModalProps) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse: cada apertura vuelve a cargar la lista. */}
		<DriverSheet
			loadDrivers={loadDrivers}
			loading={loading}
			onClose={onClose}
			onAssign={onAssign}
		/>
	</AnimatedModal>
);

const DriverSheet = ({
	loadDrivers,
	loading: assigning,
	onClose,
	onAssign,
}: Omit<AssignDriverModalProps, "visible">) => {
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const [drivers, setDrivers] = useState<OwnDriver[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [choice, setChoice] = useState<string | null>(null);
	const form = useFormErrors();

	useEffect(() => {
		let cancelled = false;
		loadDrivers()
			.then((result) => !cancelled && setDrivers(result))
			.catch((err) => !cancelled && setError(friendlyMessage(err.message)))
			.finally(() => !cancelled && setLoading(false));
		return () => {
			cancelled = true;
		};
	}, [loadDrivers]);

	const option = (
		id: string,
		icon: React.ComponentProps<typeof Ionicons>["name"],
		title: string,
		lines: { text: string; warn?: boolean }[],
		disabled = false,
	) => {
		const selected = choice === id;
		return (
			<TouchableOpacity
				key={id}
				onPress={() => setChoice(id)}
				// Fuera de su horario no se le puede asignar: la base también lo rechaza (L-69).
				disabled={disabled}
				activeOpacity={0.7}
				style={[
					styles.row,
					{
						borderColor: selected ? colors.businessBg : colors.borderLight,
						backgroundColor: colors.backgroundLight,
						opacity: disabled ? 0.5 : 1,
					},
				]}
			>
				<Ionicons name={icon} size={22} color={colors.businessBg} />
				<View style={styles.rowText}>
					<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{title}</Text>
					{lines.map((l) => (
						<Text
							key={l.text}
							style={{ color: l.warn ? colors.warning : colors.textSecondaryLight, fontSize: FontSize.sm }}
						>
							{l.text}
						</Text>
					))}
				</View>
				<SelectionMark type="radio" selected={selected} />
			</TouchableOpacity>
		);
	};

	// «El que tenga menos pedidos» solo tiene sentido si hay con quién comparar.
	const { errorOf, validate } = form.check({ driver: !choice && "Elige un repartidor" });
	const canPickLeastBusy = drivers.filter((d) => d.onShift).length > 1;

	return (
		<View
			style={[
				styles.sheet,
				{
					backgroundColor: colors.surfaceLight,
					maxHeight: height * 0.8,
				},
			]}
		>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>
				Asignar repartidor propio
			</Text>

			{loading ? (
				<ActivityIndicator style={styles.state} color={colors.businessBg} />
			) : error ? (
				<Text style={[styles.hint, { color: colors.error }]}>{error}</Text>
			) : drivers.length === 0 ? (
				<Text style={[styles.hint, { color: colors.textSecondaryLight }]}>
					Aún no tienes repartidores propios registrados. Puedes entregarlo tú o
					anunciarlo a repartidores independientes.
				</Text>
			) : (
				<ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
					{canPickLeastBusy &&
						option(LEAST_BUSY, "people-outline", "El que tenga menos pedidos", [
							{ text: "Se asigna directo al repartidor disponible con menos pedidos en curso." },
						])}
					{drivers.map((d) =>
						option(
							d.id,
							"bicycle-outline",
							d.name,
							[
								...(!d.onShift ? [{ text: "Fuera de su horario: no se le puede asignar", warn: true }] : []),
								...(d.phone ? [{ text: d.phone }] : []),
							],
							!d.onShift,
						),
					)}
				</ScrollView>
			)}

			<FieldError flush message={errorOf("driver")} />
			<SheetActions notice={form.notice}
				cancelTitle="Cancelar"
				confirmTitle="Asignar"
				loading={assigning}
				onCancel={onClose}
				onConfirm={() => validate() && choice && onAssign(choice)}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: {
		padding: Spacing.lg,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		gap: Spacing.sm + 2,
	},
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	hint: { fontSize: FontSize.sm, lineHeight: 20 },
	state: { paddingVertical: Spacing.lg },
	list: { flexGrow: 0 },
	listContent: { gap: Spacing.sm },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
	rowText: { flex: 1 },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
