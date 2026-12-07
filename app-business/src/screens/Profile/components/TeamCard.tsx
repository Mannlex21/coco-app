import {
	View,
	StyleSheet,
	TouchableOpacity,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";

export const TeamCard = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const hasService = useAppStore(
		(s) => s.activeBusiness?.fulfillmentModes.includes("service") ?? false,
	);

	return (
		<View style={styles.sectionContainer}>
			<Text style={[styles.sectionTitle, { color: colors.textSecondaryLight }]}>
				Equipo
			</Text>

			<TouchableOpacity
				style={styles.optionRow}
				onPress={() => navigation.navigate("Drivers")}
				activeOpacity={0.6}
			>
				<View style={styles.optionLeft}>
					<Ionicons
						name="bicycle"
						size={22}
						color={colors.textSecondaryLight}
					/>
					<Text
						style={[
							styles.optionLabel,
							{ color: colors.textPrimaryLight },
						]}
					>
						Mis repartidores
					</Text>
				</View>
				<Ionicons
					name="chevron-forward"
					size={20}
					color={colors.textSecondaryLight}
				/>
			</TouchableOpacity>
			{hasService && (
				<TouchableOpacity
					style={styles.optionRow}
					onPress={() => navigation.navigate("PaymentSettings")}
					activeOpacity={0.6}
				>
					<View style={styles.optionLeft}>
						<Ionicons
							name="card-outline"
							size={22}
							color={colors.textSecondaryLight}
						/>
						<Text
							style={[
								styles.optionLabel,
								{ color: colors.textPrimaryLight },
							]}
						>
							Apartado y datos bancarios
						</Text>
					</View>
					<Ionicons
						name="chevron-forward"
						size={20}
						color={colors.textSecondaryLight}
					/>
				</TouchableOpacity>
			)}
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
