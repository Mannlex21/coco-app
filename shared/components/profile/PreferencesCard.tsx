import { AppSwitch } from "@coco/shared/components/AppSwitch";
import { View, StyleSheet  } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { Spacing } from "@coco/shared/config/theme";
import { BiometricRow } from "@coco/shared/components/profile/BiometricRow";
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";

interface Props {
	/** Ruta de la pantalla de direcciones; solo las apps que la tienen muestran la opción. */
	addressesRoute?: string;
	/** Ruta de "Mis tarjetas". */
	cardsRoute?: string;
	/** Ruta de «Mis sellos» (solo app-clientes). */
	stampsRoute?: string;
}

export const PreferencesCard = ({ addressesRoute, cardsRoute, stampsRoute }: Props) => {
	const { colors, isDark, toggleTheme } = useTheme();
	const navigation = useNavigation<any>();
	const hasBank = useAppStore((s) => s.appRole === "business" || s.appRole === "driver");
	const icon = (name: any) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;

	return (
		<View style={styles.wrap}>
			<MenuSectionTitle>Preferencias</MenuSectionTitle>
			<MenuCard>
				<MenuRow
					title="Modo oscuro"
					leading={icon(isDark ? "moon" : "sunny")}
					right={
						<AppSwitch
							value={isDark}
							onValueChange={toggleTheme}
						/>
					}
				/>
				{addressesRoute && (
					<MenuRow title="Direcciones" leading={icon("location")} onPress={() => navigation.navigate(addressesRoute)} />
				)}
				{cardsRoute && (
					<MenuRow title={hasBank ? "Tarjetas y cuenta bancaria" : "Mis tarjetas"} leading={icon("card")} onPress={() => navigation.navigate(cardsRoute)} />
				)}
				{stampsRoute && (
					<MenuRow title="Mis sellos" leading={icon("gift")} onPress={() => navigation.navigate(stampsRoute)} />
				)}
				<BiometricRow />
				<MenuRow title="Notificaciones" leading={icon("notifications")} onPress={() => navigation.navigate("Inbox")} last />
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({ wrap: { gap: Spacing.sm } });
