import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { Text } from "@coco/shared/components/Typography";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";

interface Destination {
	name: string;
	params?: object;
}

export interface AddChoice {
	title: string;
	// Ej. "producto": «Elige productos que ya están…» / «Crea producto ahora…».
	noun: string;
	existing: Destination;
	create: Destination;
}

// Paso común para agregar un ítem a la lista de su padre: elegir uno existente o crear uno nuevo.
export const AddItemSheet = ({ choice, onClose }: { choice: AddChoice | null; onClose: () => void }) => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();

	// El panel se cierra antes de cambiar de pantalla para que no quede encima de ella.
	const go = (d: Destination) => {
		onClose();
		setTimeout(() => navigation.navigate(d.name, d.params), 250);
	};

	const option = (icon: React.ComponentProps<typeof Ionicons>["name"], label: string, hint: string, to: Destination) => (
		<TouchableOpacity
			style={[styles.option, { borderColor: colors.borderLight }]}
			onPress={() => go(to)}
			activeOpacity={0.7}
			accessibilityRole="button"
		>
			<Ionicons name={icon} size={28} color={colors.businessBg} />
			<View style={styles.text}>
				<Text style={[styles.optionTitle, { color: colors.textPrimaryLight }]}>{label}</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{hint}</Text>
			</View>
			<Ionicons name="chevron-forward" size={20} color={colors.textSecondaryLight} />
		</TouchableOpacity>
	);

	return (
		<AnimatedModal visible={!!choice} onRequestClose={onClose} variant="sheet">
			{choice && (
				<View style={[styles.body, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{choice.title}</Text>
					{option("list-outline", "Agregar existente", `Elige ${choice.noun}s que ya están en tu catálogo.`, choice.existing)}
					{option("add-circle-outline", "Crear nuevo", `Crea ${choice.noun} ahora y se agrega a la lista.`, choice.create)}
				</View>
			)}
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	body: { padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	option: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		padding: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.lg,
	},
	text: { flex: 1, gap: 2 },
	optionTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
