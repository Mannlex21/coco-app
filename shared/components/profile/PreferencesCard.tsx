import {
	View,
	StyleSheet,
	TouchableOpacity,
	Switch,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useNavigation } from "@react-navigation/native";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";

interface Props {
	/** Ruta de la pantalla de direcciones; solo la app de cliente la tiene y muestra la opción. */
	addressesRoute?: string;
}

export const PreferencesCard = ({ addressesRoute }: Props) => {
	const { colors, isDark, toggleTheme } = useTheme();
	const accent = useRoleColor();
	const navigation = useNavigation<any>();

	// Mapeo semántico directo
	const separatorColor = colors.borderLight;
	const textColor = colors.textPrimaryLight;
	const iconColor = colors.textSecondaryLight;
	const subTextColor = colors.textSecondaryLight;

	return (
		<View style={styles.sectionContainer}>
			<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>
				Preferencias
			</Text>

			{/* Opción de Modo Oscuro */}
			<View
				style={[
					styles.optionRow,
					{ borderBottomColor: separatorColor },
				]}
			>
				<View style={styles.optionLeft}>
					<Ionicons
						name={isDark ? "moon" : "sunny"}
						size={22}
						color={iconColor}
					/>
					<Text style={[styles.optionLabel, { color: textColor }]}>
						Modo Oscuro
					</Text>
				</View>

				<Switch
					value={isDark}
					onValueChange={toggleTheme}
					trackColor={{
						false: colors.borderLight, // Más sutil que un color transparente
						true: accent,
					}}
					thumbColor={colors.textOnPrimary}
				/>
			</View>

			{addressesRoute && (
				<TouchableOpacity
					style={[styles.optionRow, { borderBottomColor: separatorColor }]}
					onPress={() => navigation.navigate(addressesRoute)}
					activeOpacity={0.6}
				>
					<View style={styles.optionLeft}>
						<Ionicons name="location" size={22} color={iconColor} />
						<Text style={[styles.optionLabel, { color: textColor }]}>Direcciones</Text>
					</View>
					<Ionicons name="chevron-forward" size={20} color={subTextColor} />
				</TouchableOpacity>
			)}

			{/* Opción de Notificaciones */}
			<TouchableOpacity
				style={[styles.optionRow, { borderBottomWidth: 0 }]}
				onPress={() => navigation.navigate("Notifications")}
				activeOpacity={0.6}
			>
				<View style={styles.optionLeft}>
					<Ionicons
						name="notifications"
						size={22}
						color={iconColor}
					/>
					<Text style={[styles.optionLabel, { color: textColor }]}>
						Notificaciones
					</Text>
				</View>
				<Ionicons
					name="chevron-forward"
					size={20}
					color={subTextColor}
				/>
			</TouchableOpacity>
		</View>
	);
};

const styles = StyleSheet.create({
	sectionContainer: {
		width: "100%",
		paddingVertical: Spacing.sm,
	},
	sectionTitle: {
		fontSize: FontSize.sm,
		fontWeight: FontWeight.bold,
		marginBottom: Spacing.sm,
		paddingLeft: Spacing.xs,
	},
	optionRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.xs,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	optionLeft: {
		flexDirection: "row",
		alignItems: "center",
	},
	optionLabel: {
		fontSize: FontSize.md,
		fontWeight: FontWeight.medium,
		marginLeft: Spacing.md,
	},
});
