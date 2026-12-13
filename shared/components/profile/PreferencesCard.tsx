import { Switch, View, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { Spacing } from "@coco/shared/config/theme";
import { BiometricRow } from "@coco/shared/components/profile/BiometricRow";
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";

interface Props {
	/** Ruta de la pantalla de direcciones; solo las apps que la tienen muestran la opción. */
	addressesRoute?: string;
}

export const PreferencesCard = ({ addressesRoute }: Props) => {
	const { colors, isDark, toggleTheme } = useTheme();
	const accent = useRoleColor();
	const navigation = useNavigation<any>();
	const icon = (name: any) => <Ionicons name={name} size={22} color={colors.textSecondaryLight} />;

	return (
		<View style={styles.wrap}>
			<MenuSectionTitle>Preferencias</MenuSectionTitle>
			<MenuCard>
				<MenuRow
					title="Modo oscuro"
					leading={icon(isDark ? "moon" : "sunny")}
					right={
						<Switch
							value={isDark}
							onValueChange={toggleTheme}
							trackColor={{ false: colors.borderLight, true: accent }}
							thumbColor={colors.textOnPrimary}
						/>
					}
				/>
				{addressesRoute && (
					<MenuRow title="Direcciones" leading={icon("location")} onPress={() => navigation.navigate(addressesRoute)} />
				)}
				<BiometricRow />
				<MenuRow title="Notificaciones" leading={icon("notifications")} onPress={() => navigation.navigate("Inbox")} last />
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({ wrap: { gap: Spacing.sm } });
