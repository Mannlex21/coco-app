import { View, type ViewStyle } from "react-native";
import { NoticeBar } from "@coco/shared/components/NoticeBar";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useNoDrivers } from "@/hooks/useNoDrivers";

/** Aviso mientras un negocio con envío a domicilio no tiene a quién mandar. */
export const NoDriversNotice = ({ style }: { style?: ViewStyle }) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const business = useAppStore((s) => s.activeBusiness);
	const none = useNoDrivers(business?.fulfillmentModes?.includes("delivery") ? business.id : undefined);
	if (!none) return null;
	return (
		<View style={style}>
			<NoticeBar
				icon="bicycle-outline"
				accent={colors.warning}
				text="No hay repartidores disponibles"
				onPress={() =>
					showDialog({
						title: "Sin repartidores disponibles",
						message:
							"Ni tus repartidores ni un independiente de tu zona están disponibles. Acepta pedidos a domicilio solo si puedes enviarlos.",
						intent: "warning",
					})
				}
			/>
		</View>
	);
};
