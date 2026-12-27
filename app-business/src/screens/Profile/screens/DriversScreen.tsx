import { useCallback } from "react";
import {
	View,
	StyleSheet,
	FlatList,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BusinessDriver } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatSchedule } from "@coco/shared/utils/weeklySchedule";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { usePermission } from "@coco/shared/hooks/useStaffAccess";
import { useBusinessDrivers } from "@coco/shared/hooks/supabase/useBusinessDrivers";
import { useDialog } from "@coco/shared/providers";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import {
	EmptyState,
	FloatingButton,
	ScreenHeader,
} from "@coco/shared/components";

const getInitials = (name: string) =>
	name
		.split(" ")
		.filter(Boolean)
		.map((n) => n[0])
		.join("")
		.toUpperCase()
		.substring(0, 2) || "R";

export const DriversScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const { drivers, loading, error, fetchDrivers, removeDriver } =
		useBusinessDrivers();
	// Invitar, editar y quitar repartidores es de quien tenga el permiso; a quién se asigna cada pedido se elige desde el pedido.
	const canManage = usePermission("drivers_manage");

	// Al volver de "Agregar repartidor" la lista se refresca sola.
	useFocusEffect(
		useCallback(() => {
			fetchDrivers();
		}, [fetchDrivers]),
	);

	const confirmRemove = (driver: BusinessDriver) => {
		const isPending = driver.status === "pending";
		showDialog({
			title: isPending ? "Cancelar invitación" : "Quitar repartidor",
			message: isPending
				? `¿Cancelar la invitación enviada a ${driver.name}?`
				: `${driver.name} dejará de ser repartidor de tu negocio y no podrás asignarle pedidos.`,
			intent: "error",
			type: "options",
			onConfirm: () => {
				removeDriver(driver.id).catch(() =>
					showDialog({
						title: "Error",
						message: "No se pudo completar la acción.",
						intent: "error",
					}),
				);
			},
		});
	};

	const renderItem = ({ item }: { item: BusinessDriver }) => {
		const isPending = item.status === "pending";
		return (
			<TouchableOpacity
				disabled={isPending || !canManage}
				activeOpacity={0.7}
				onPress={() =>
					navigation.navigate("DriverSettings", { linkId: item.id })
				}
				style={[
					styles.row,
					{
						backgroundColor: colors.inputBg,
						borderColor: colors.borderLight,
					},
				]}
			>
				<View
					style={[
						styles.avatar,
						{ backgroundColor: colors.businessLight },
					]}
				>
					<Text
						style={[
							styles.avatarText,
							{ color: colors.businessBg },
						]}
					>
						{getInitials(item.name)}
					</Text>
				</View>

				<View style={styles.rowText}>
					<Text
						style={[
							styles.name,
							{ color: colors.textPrimaryLight },
						]}
						numberOfLines={1}
					>
						{item.name}
					</Text>
					{item.phone ? (
						<Text
							style={[
								styles.phone,
								{ color: colors.textSecondaryLight },
							]}
						>
							{item.phone}
						</Text>
					) : null}
					{!isPending && (
						<Text
							style={[
								styles.phone,
								{ color: colors.textSecondaryLight },
							]}
						>
							{formatSchedule(item.schedule)}
						</Text>
					)}
					<View
						style={[
							styles.badge,
							{
								backgroundColor: isPending
									? colors.warningLight
									: item.paused
										? colors.inputBg
										: colors.successLight,
							},
						]}
					>
						<Text
							style={[
								styles.badgeText,
								{
									color: isPending
										? colors.warning
										: item.paused
											? colors.textSecondaryLight
											: colors.success,
								},
							]}
						>
							{isPending
								? "Esperando aceptación"
								: item.paused
									? "Pausado"
									: "Activo"}
						</Text>
					</View>
				</View>

				{canManage && (
					<TouchableOpacity
						onPress={() => confirmRemove(item)}
						hitSlop={8}
						activeOpacity={0.6}
					>
						<Ionicons
							name="trash-outline"
							size={20}
							color={colors.error}
						/>
					</TouchableOpacity>
				)}
			</TouchableOpacity>
		);
	};

	return (
		<View
			style={[
				styles.container,
				{ backgroundColor: colors.backgroundLight },
			]}
		>
			<View
				style={{
					borderBottomWidth: StyleSheet.hairlineWidth,
					borderBottomColor: colors.borderLight,
				}}
			>
				<ScreenHeader
					title="Mis repartidores"
					onBack={() => navigation.goBack()}
					fontSizeTitle={FontSize.xl}
				/>
			</View>

			{!activeBusiness ? (
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="Sin negocio activo"
					description="Registra o selecciona un negocio para administrar a tus repartidores."
				/>
			) : loading && drivers.length === 0 ? (
				<ActivityIndicator
					style={styles.state}
					color={colors.businessBg}
				/>
			) : error ? (
				<Text style={[styles.error, { color: colors.error }]}>
					{error}
				</Text>
			) : (
				<FlatList
					data={drivers}
					keyExtractor={(d) => d.id}
					renderItem={renderItem}
					contentContainerStyle={[
						styles.list,
						{ paddingBottom: insets.bottom + 96 },
					]}
					ListEmptyComponent={
						<EmptyState
							isFiltering={false}
							colors={colors}
							title="Aún no tienes repartidores"
							description="Pídele a tu repartidor el código que genera en su app y agrégalo aquí. Él deberá aceptar la invitación."
						/>
					}
				/>
			)}

			{canManage && activeBusiness && activeBusiness.status !== "active" && (
				<Text style={[styles.inactiveNote, { color: colors.textSecondaryLight, backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
					{activeBusiness.status === "pending_approval"
						? "Podrás agregar repartidores cuando la plataforma apruebe tu negocio."
						: "Podrás agregar repartidores cuando tu negocio esté activo."}
				</Text>
			)}
			{canManage && activeBusiness?.status === "active" && (
				<FloatingButton
					label="Agregar repartidor"
					bar
					onPress={() => navigation.navigate("DriverAdd")}
				/>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	inactiveNote: {
		position: "absolute",
		left: Spacing.md,
		right: Spacing.md,
		bottom: Spacing.lg,
		padding: Spacing.md,
		borderRadius: 8,
		borderWidth: StyleSheet.hairlineWidth,
		fontSize: FontSize.sm,
		textAlign: "center",
	},
	list: {
		padding: Spacing.md,
		gap: Spacing.sm,
	},
	state: { marginTop: Spacing.xl },
	error: {
		textAlign: "center",
		margin: Spacing.lg,
		fontSize: FontSize.md,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		padding: Spacing.md,
		borderRadius: BorderRadius.md,
		borderWidth: 1,
	},
	avatar: {
		width: 44,
		height: 44,
		borderRadius: BorderRadius.full,
		justifyContent: "center",
		alignItems: "center",
		marginRight: Spacing.md,
	},
	avatarText: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.bold,
	},
	rowText: { flex: 1 },
	name: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.semibold,
	},
	phone: {
		fontSize: FontSize.sm,
		marginTop: 2,
	},
	badge: {
		alignSelf: "flex-start",
		borderRadius: BorderRadius.sm,
		paddingHorizontal: Spacing.sm,
		paddingVertical: 2,
		marginTop: Spacing.xs,
	},
	badgeText: {
		fontSize: FontSize.xs,
		fontWeight: FontWeight.semibold,
	},
});
