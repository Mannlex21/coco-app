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
	/** En un pedido: el negocio acepta tarjeta. */
	acceptsCard?: boolean;
	cardHint?: string;
}

/**
 * Forma de pago de un pedido, cita o mandado. El admin puede apagar cada una (`pay_<tipo>_<forma>`) y la base lo
 * vuelve a validar. La tarjeta existe en pedidos de productos y mandados.
 */
export const PaymentMethod = ({
	type,
	hint,
	value = "cash",
	onChange,
	acceptsCard = true,
	cardHint = "Pagas ahora. Si el pedido se cancela, se te devuelve.",
}: Props) => {
	const { colors } = useTheme();
	const settings = usePlatformSettings("pay_");
	const cash = settings?.[`pay_${type}_cash`] !== 0;
	const card = type !== "service" && acceptsCard && settings?.[`pay_${type}_card`] === 1;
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
					hint={cardHint}
					onPress={() => onChange?.("card")}
				/>
			)}
		</>
	);
};
