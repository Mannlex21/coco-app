import { useEffect, useState } from "react";
import {
	View,
	useWindowDimensions,
	StyleSheet,
	TouchableOpacity,
	ActivityIndicator,
	FlatList,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AnimatedModal } from "@coco/shared/components";
import type { OwnDriver } from "@coco/shared/hooks/supabase/useOrders";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

interface AssignDriverModalProps {
	visible: boolean;
	loadDrivers: () => Promise<OwnDriver[]>;
	onClose: () => void;
	onSelect: (driver: OwnDriver) => void;
}

export const AssignDriverModal = ({
	visible,
	loadDrivers,
	onClose,
	onSelect,
}: AssignDriverModalProps) => (
	<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse: cada apertura vuelve a cargar la lista. */}
		<DriverSheet
			loadDrivers={loadDrivers}
			onClose={onClose}
			onSelect={onSelect}
		/>
	</AnimatedModal>
);

const DriverSheet = ({
	loadDrivers,
	onClose,
	onSelect,
}: Omit<AssignDriverModalProps, "visible">) => {
	const { colors } = useTheme();
	const { height } = useWindowDimensions();
	const [drivers, setDrivers] = useState<OwnDriver[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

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

	return (
		<>
			<View
				style={[
					styles.sheet,
					{
						backgroundColor: colors.surfaceLight,
						maxHeight: height * 0.7,
					},
				]}
			>
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					Asignar repartidor propio
				</Text>

				{loading ? (
					<ActivityIndicator
						style={styles.state}
						color={colors.businessBg}
					/>
				) : error ? (
					<Text style={[styles.hint, { color: colors.error }]}>
						{error}
					</Text>
				) : drivers.length === 0 ? (
					<Text
						style={[
							styles.hint,
							{ color: colors.textSecondaryLight },
						]}
					>
						Aún no tienes repartidores propios registrados. Mientras
						tanto, el pedido queda visible para repartidores
						independientes.
					</Text>
				) : (
					<FlatList
						data={drivers}
						keyExtractor={(d) => d.id}
						style={styles.list}
						renderItem={({ item }) => (
							<TouchableOpacity
								onPress={() => onSelect(item)}
								// Fuera de su horario no se le puede asignar: la base también lo rechaza (L-69).
								disabled={!item.onShift}
								activeOpacity={0.7}
								style={[
									styles.row,
									{
										borderBottomColor: colors.borderLight,
										opacity: item.onShift ? 1 : 0.5,
									},
								]}
							>
								<Ionicons
									name="bicycle-outline"
									size={22}
									color={colors.businessBg}
								/>
								<View style={styles.rowText}>
									<Text
										style={[
											styles.name,
											{
												color: colors.textPrimaryLight,
											},
										]}
									>
										{item.name}
									</Text>
									{!item.onShift ? (
										<Text
											style={{
												color: colors.warning,
												fontSize: FontSize.sm,
											}}
										>
											Fuera de su horario: no se le puede asignar
										</Text>
									) : null}
									{item.phone ? (
										<Text
											style={{
												color: colors.textSecondaryLight,
												fontSize: FontSize.sm,
											}}
										>
											{item.phone}
										</Text>
									) : null}
								</View>
							</TouchableOpacity>
						)}
					/>
				)}

				<TouchableOpacity onPress={onClose} style={styles.dismiss}>
					<Text style={{ color: colors.textSecondaryLight }}>
						Cerrar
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
	hint: { fontSize: FontSize.sm, lineHeight: 20 },
	state: { paddingVertical: Spacing.lg },
	list: { flexGrow: 0 },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md - 4,
		paddingVertical: Spacing.md - 2,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	rowText: { flex: 1 },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	dismiss: { alignItems: "center", paddingVertical: Spacing.sm },
});
