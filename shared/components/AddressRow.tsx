import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import type { SavedAddress } from "@coco/shared/hooks/useAddresses";

interface Props {
	address: SavedAddress;
	onPress: () => void;
	onEdit?: () => void;
	onRemove: () => void;
}

/**
 * Una dirección guardada. Tocarla la vuelve la predeterminada (la de las entregas y el municipio de la cuenta).
 * La usan la hoja de entrega del cliente y Perfil → Direcciones en las tres apps.
 */
export const AddressRow = ({ address, onPress, onEdit, onRemove }: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const active = address.isDefault;
	return (
		<TouchableOpacity
			style={[styles.row, { borderColor: active ? accent : colors.borderLight }]}
			onPress={onPress}
			activeOpacity={0.8}
			accessibilityLabel={active ? `${address.name}, predeterminada` : `Usar ${address.name} como predeterminada`}
		>
			<Ionicons
				name={active ? "radio-button-on" : "radio-button-off"}
				size={22}
				color={active ? accent : colors.textSecondaryLight}
			/>
			<View style={{ flex: 1 }}>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>
					{address.name}
					{active && <Text style={{ color: accent, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}> · Predeterminada</Text>}
				</Text>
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
