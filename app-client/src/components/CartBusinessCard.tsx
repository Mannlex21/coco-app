import { ActivityIndicator, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BusinessIdentityCard } from "@coco/shared/components/BusinessIdentityCard";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	business?: Business | null;
	loading?: boolean;
	isService: boolean;
	/** Con él, al tocar la tarjeta se abre la tienda. */
	onPress?: () => void;
	/** Con él se muestra el icono para vaciar el carrito. */
	onClear?: () => void;
}

/** La tienda del carrito: la misma tarjeta en «Tu carrito» y «Confirmar pedido». */
export const CartBusinessCard = ({ business, loading, isService, onPress, onClear }: Props) => {
	const { colors } = useTheme();
	return (
		<BusinessIdentityCard
			logoUrl={business?.logoUrl}
			name={business?.name ?? "Tu pedido"}
			nameSlot={loading ? <ActivityIndicator color={colors.clientBg} /> : undefined}
			subtitle={isService ? "Servicios por agendar" : "Productos"}
			onPress={onPress}
			accessibilityLabel={onPress ? "Abrir la tienda para agregar más" : undefined}
			right={
				onClear ? (
					<TouchableOpacity onPress={onClear} hitSlop={8} accessibilityRole="button" accessibilityLabel="Vaciar carrito">
						<Ionicons name="trash-outline" size={22} color={colors.error} />
					</TouchableOpacity>
				) : undefined
			}
		/>
	);
};
