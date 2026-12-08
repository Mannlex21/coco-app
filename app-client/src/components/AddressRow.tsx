import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { SavedAddress } from "@/hooks/useAddresses";

interface Props {
	address: SavedAddress;
	/** Es la dirección elegida para las entregas. */
	active: boolean;
	onPress: () => void;
	onEdit?: () => void;
	onRemove: () => void;
}

/** Una dirección guardada: sirve para elegirla (hoja de entrega) y para administrarla (Perfil → Direcciones). */
export const AddressRow = ({ address, active, onPress, onEdit, onRemove }: Props) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			style={[styles.row, { borderColor: active ? colors.clientBg : colors.borderLight }]}
			onPress={onPress}
			activeOpacity={0.8}
		>
			<Ionicons
				name={active ? "radio-button-on" : "radio-button-off"}
				size={22}
				color={active ? colors.clientBg : colors.textSecondaryLight}
			/>
			<View style={{ flex: 1 }}>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{address.name}</Text>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={2}>
					{address.address}
				</Text>
			</View>
			{onEdit && (
				<TouchableOpacity onPress={onEdit} hitSlop={10} accessibilityLabel="Editar dirección">
					<Ionicons name="create-outline" size={20} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			)}
			<TouchableOpacity onPress={onRemove} hitSlop={10} accessibilityLabel="Eliminar dirección">
				<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
			</TouchableOpacity>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
});
