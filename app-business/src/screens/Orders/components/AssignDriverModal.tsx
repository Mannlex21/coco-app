import { useEffect, useState } from "react";
import {
	Modal,
	View,
	Text,
	StyleSheet,
	TouchableOpacity,
	ActivityIndicator,
	FlatList,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { OwnDriver } from "@coco/shared/hooks/supabase/useOrders";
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
	<Modal
		visible={visible}
		transparent
		animationType="slide"
		onRequestClose={onClose}
	>
		{/* Modal desmonta sus hijos al cerrarse: cada apertura vuelve a cargar la lista. */}
		<DriverSheet
			loadDrivers={loadDrivers}
			onClose={onClose}
			onSelect={onSelect}
		/>
	</Modal>
);

const DriverSheet = ({
	loadDrivers,
	onClose,
	onSelect,
}: Omit<AssignDriverModalProps, "visible">) => {
	const { colors } = useTheme();
	const [drivers, setDrivers] = useState<OwnDriver[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;
		loadDrivers()
			.then((result) => !cancelled && setDrivers(result))
			.catch((err) => !cancelled && setError(err.message))
			.finally(() => !cancelled && setLoading(false));
		return () => {
			cancelled = true;
		};
	}, [loadDrivers]);

	return (
		<View style={styles.overlay}>
			<TouchableOpacity
				style={StyleSheet.absoluteFill}
				activeOpacity={1}
				onPress={onClose}
			/>
			<View
				style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}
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
								activeOpacity={0.7}
								style={[
									styles.row,
									{
										borderBottomColor: colors.borderLight,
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
		</View>
	);
};

const styles = StyleSheet.create({
	overlay: {
		flex: 1,
		justifyContent: "flex-end",
		backgroundColor: "rgba(0,0,0,0.45)",
	},
	sheet: {
		padding: Spacing.lg,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		gap: Spacing.sm + 2,
		maxHeight: "70%",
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
