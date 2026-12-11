import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { ScreenHeader } from "@coco/shared/components";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";

interface Destination {
	name: string;
	params?: object;
}

interface RouteParams {
	title: string;
	// Ej. "producto": «Agregar producto existente» / «Crear producto nuevo».
	noun: string;
	existing: Destination;
	create: Destination;
}

// Paso común para agregar un ítem a la lista de su padre: elegir uno existente o crear uno nuevo.
// Reemplaza esta pantalla por el destino, de modo que al terminar se vuelve al formulario padre.
export const AddItemScreen = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const { title, noun, existing, create } = useRoute<any>().params as RouteParams;

	const go = (d: Destination) => navigation.replace(d.name, d.params);

	const Option = ({
		icon,
		label,
		hint,
		onPress,
	}: {
		icon: React.ComponentProps<typeof Ionicons>["name"];
		label: string;
		hint: string;
		onPress: () => void;
	}) => (
		<TouchableOpacity
			style={[
				styles.option,
				{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
			]}
			onPress={onPress}
			activeOpacity={0.7}
		>
			<Ionicons name={icon} size={28} color={colors.businessBg} />
			<View style={{ flex: 1, gap: 2 }}>
				<Text style={[styles.optionTitle, { color: colors.textPrimaryLight }]}>
					{label}
				</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					{hint}
				</Text>
			</View>
			<Ionicons name="chevron-forward" size={20} color={colors.textSecondaryLight} />
		</TouchableOpacity>
	);

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={title}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<View style={styles.body}>
				<Option
					icon="list-outline"
					label="Agregar existente"
					hint={`Elige ${noun}s que ya están en tu catálogo.`}
					onPress={() => go(existing)}
				/>
				<Option
					icon="add-circle-outline"
					label="Crear nuevo"
					hint={`Crea ${noun} ahora y se agrega a la lista.`}
					onPress={() => go(create)}
				/>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	body: { padding: Spacing.md, gap: Spacing.md },
	option: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		padding: Spacing.lg,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	optionTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
