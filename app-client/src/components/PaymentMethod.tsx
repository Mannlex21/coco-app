import { OptionRow } from "@coco/shared/components/OptionRow";
import { Text } from "@coco/shared/components/Typography";
import { FontSize } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";

interface Props {
	type: "order" | "service" | "errand";
	hint?: string;
	value?: "cash" | "card";
	onChange?: (value: "cash" | "card") => void;
}

/**
 * Forma de pago de un pedido, cita o mandado. El admin puede apagar cada una (`pay_<tipo>_<forma>`) y la base lo
 * vuelve a validar. La tarjeta solo existe en pedidos de productos.
 */
export const PaymentMethod = ({ type, hint, value = "cash", onChange }: Props) => {
	const { colors } = useTheme();
	const settings = usePlatformSettings("pay_");
	const cash = settings?.[`pay_${type}_cash`] !== 0;
	const card = type === "order" && settings?.pay_order_card === 1;
	if (!cash && !card) {
		return (
			<Text style={{ color: colors.warning, fontSize: FontSize.sm }}>
				Por ahora no hay formas de pago disponibles.
			</Text>
		);
	}
	return (
		<>
			{cash && (
				<OptionRow
					type="radio"
					selected={value === "cash"}
					label="Efectivo"
					hint={hint}
					onPress={() => onChange?.("cash")}
				/>
			)}
			{card && (
				<OptionRow
					type="radio"
					selected={value === "card"}
					label="Tarjeta"
					hint="Pagas ahora. Si el pedido se cancela, se te devuelve."
					onPress={() => onChange?.("card")}
				/>
			)}
		</>
	);
};
