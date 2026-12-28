import { View, StyleSheet } from "react-native";
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useIsOwner, usePermission } from "@coco/shared/hooks/useStaffAccess";

export const TeamCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const hasService = useAppStore(
		(s) => s.activeBusiness?.fulfillmentModes.includes("service") ?? false,
	);
	const isStaffMode = useAppStore((s) => s.accessMode === "staff");
	const isOwner = useIsOwner();
	const canManageDrivers = usePermission("drivers_manage");
	const canAssign = usePermission("orders_assign");

	const items: { icon: any; label: string; screen: string }[] = [
		...((canManageDrivers || canAssign) ? [{ icon: "bicycle", label: "Mis repartidores", screen: "Drivers" }] : []),
		...(isOwner ? [{ icon: "people-outline", label: "Trabajadores", screen: "Staff" }] : []),
		...(isOwner ? [{ icon: "card-outline", label: "Saldo y movimientos", screen: "PaymentSettings" }] : []),
		...(isOwner ? [{ icon: "gift-outline", label: "Tarjeta de sellos", screen: "StampCard" }] : []),
		...(isStaffMode ? [{ icon: "briefcase-outline", label: "Trabajar en un negocio", screen: "MyStaff" }] : []),
	];
	items.push({ icon: "musical-notes-outline", label: "Tono de avisos", screen: "Tone" });

	return (
		<View style={styles.wrap}>
			<MenuSectionTitle>Equipo y avisos</MenuSectionTitle>
			<MenuCard>
				{items.map((it, i) => (
					<MenuRow
						key={it.screen}
						title={it.label}
						leading={<Ionicons name={it.icon} size={22} color={colors.textSecondaryLight} />}
						onPress={() => navigation.navigate(it.screen)}
						last={i === items.length - 1}
					/>
				))}
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({ wrap: { gap: Spacing.sm } });
