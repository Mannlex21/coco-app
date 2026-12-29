import { useCallback, useState } from "react";
import { View, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BusinessStaffMember } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusinessStaff } from "@coco/shared/hooks/supabase/useBusinessStaff";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { EmptyState, FloatingButton, ScreenHeader } from "@coco/shared/components";

const getInitials = (name: string) =>
	name.split(" ").filter(Boolean).map((n) => n[0]).join("").toUpperCase().substring(0, 2) || "T";

export const StaffScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const activeBusiness = useAppStore((state) => state.activeBusiness);
	const { staff, loading, error, fetchStaff, removeStaff } = useBusinessStaff();

	// Quien entró con un código, sin cuenta: en qué aparato.
	const supabase = useSupabaseContext();
	const [devices, setDevices] = useState<Record<string, string>>({});

	// Al volver de "Agregar trabajador" o del detalle la lista se refresca sola.
	useFocusEffect(
		useCallback(() => {
			fetchStaff();
			if (!activeBusiness?.id) return;
			supabase
				.from("staff_devices")
				.select("user_id, device")
				.eq("business_id", activeBusiness.id)
				.then(({ data }) => setDevices(Object.fromEntries((data ?? []).map((d) => [d.user_id, d.device]))));
		}, [fetchStaff, supabase, activeBusiness?.id]),
	);

	const confirmRemove = (member: BusinessStaffMember) => {
		const isPending = member.status === "pending";
		showDialog({
			title: isPending ? "Cancelar invitación" : "Quitar trabajador",
			message: isPending
				? `¿Cancelar la invitación enviada a ${member.name}?`
				: `${member.name} dejará de tener acceso a tu negocio.`,
			intent: "error",
			type: "options",
			onConfirm: () => {
				removeStaff(member.id).catch(() =>
					showDialog({ title: "Error", message: "No se pudo completar la acción.", intent: "error" }),
				);
			},
		});
	};

	const badgeOf = (m: BusinessStaffMember) =>
		m.status === "pending"
			? { text: "Esperando aceptación", bg: colors.warningLight, fg: colors.warning }
			: m.status === "suspended"
				? { text: "Suspendido por la plataforma", bg: colors.errorLight, fg: colors.error }
				: { text: `${Object.values(m.permissions).filter(Boolean).length} permisos`, bg: colors.successLight, fg: colors.success };

	const renderItem = ({ item }: { item: BusinessStaffMember }) => {
		const badge = badgeOf(item);
		return (
			<TouchableOpacity
				disabled={item.status === "pending"}
				activeOpacity={0.7}
				onPress={() => navigation.navigate("StaffDetail", { linkId: item.id })}
				style={[styles.row, { backgroundColor: colors.inputBg, borderColor: colors.borderLight }]}
			>
				<View style={[styles.avatar, { backgroundColor: colors.businessLight }]}>
					<Text style={[styles.avatarText, { color: colors.businessBg }]}>{getInitials(item.name)}</Text>
				</View>
				<View style={styles.rowText}>
					<Text style={[styles.name, { color: colors.textPrimaryLight }]} numberOfLines={1}>
						{item.name}
					</Text>
					{item.phone ? <Text style={[styles.phone, { color: colors.textSecondaryLight }]}>{item.phone}</Text> : null}
					{devices[item.userId] ? (
						<Text style={[styles.phone, { color: colors.textSecondaryLight }]}>{devices[item.userId]} · sin cuenta</Text>
					) : null}
					<View style={[styles.badge, { backgroundColor: badge.bg }]}>
						<Text style={[styles.badgeText, { color: badge.fg }]}>{badge.text}</Text>
					</View>
				</View>
				<TouchableOpacity onPress={() => confirmRemove(item)} hitSlop={8} activeOpacity={0.6}>
					<Ionicons name="trash-outline" size={20} color={colors.error} />
				</TouchableOpacity>
			</TouchableOpacity>
		);
	};

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
				<ScreenHeader title="Trabajadores" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			</View>

			{!activeBusiness ? (
				<EmptyState
					isFiltering={false}
					colors={colors}
					title="Sin negocio activo"
					description="Registra o selecciona un negocio para administrar a tus trabajadores."
				/>
			) : loading && staff.length === 0 ? (
				<ActivityIndicator style={styles.state} color={colors.businessBg} />
			) : error ? (
				<Text style={[styles.error, { color: colors.error }]}>{error}</Text>
			) : (
				<FlatList
					data={staff}
					keyExtractor={(m) => m.id}
					renderItem={renderItem}
					contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 96 }]}
					ListHeaderComponent={
						<TouchableOpacity
							onPress={() => navigation.navigate("StaffActivity")}
							activeOpacity={0.7}
							style={[styles.activity, { backgroundColor: colors.inputBg, borderColor: colors.borderLight }]}
						>
							<Ionicons name="time-outline" size={20} color={colors.textSecondaryLight} />
							<Text style={{ flex: 1, color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
								Actividad del equipo
							</Text>
							<Ionicons name="chevron-forward" size={20} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					}
					ListEmptyComponent={
						<EmptyState
							isFiltering={false}
							colors={colors}
							title="Aún no tienes trabajadores"
							description="Toca «Agregar trabajador»: escribe su nombre, elige qué puede hacer y muéstrale el QR. No necesita cuenta ni correo."
						/>
					}
				/>
			)}

			{activeBusiness && activeBusiness.status !== "active" && (
				<Text
					style={[
						styles.inactiveNote,
						{ color: colors.textSecondaryLight, backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
					]}
				>
					Podrás agregar trabajadores cuando tu negocio esté activo.
				</Text>
			)}
			{activeBusiness?.status === "active" && (
				<FloatingButton bar label="Agregar trabajador" onPress={() => navigation.navigate("StaffAdd")} />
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
	list: { padding: Spacing.md, gap: Spacing.sm },
	state: { marginTop: Spacing.xl },
	error: { textAlign: "center", margin: Spacing.lg, fontSize: FontSize.md },
	activity: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.md,
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		marginBottom: Spacing.sm,
	},
	row: {
		flexDirection: "row",
		alignItems: "center",
		padding: Spacing.md,
		borderRadius: BorderRadius.lg,
		borderWidth: 1,
		gap: Spacing.md,
	},
	avatar: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
	avatarText: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	rowText: { flex: 1, gap: 2 },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	phone: { fontSize: FontSize.sm },
	badge: { alignSelf: "flex-start", paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.full, marginTop: 4 },
	badgeText: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
});
