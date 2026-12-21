import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ContactButtons } from "@coco/shared/components/ContactButtons";
import { OrderCard } from "@coco/shared/components/order/OrderCard";
import { RouteStepper, type RouteStep } from "@coco/shared/components/order/RouteStepper";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface StepContact {
	onRoute?: () => void;
	onCall?: () => void;
	onWhatsapp?: () => void;
	disabled?: boolean;
}

interface Props {
	title?: string;
	steps: RouteStep[];
	/** Parada con la que se abre (por defecto, la primera sin hacer). */
	initial?: string;
	/** Botones de cómo llegar y contacto de cada parada (por su clave). */
	contacts?: Record<string, StepContact | undefined>;
	/** Mapa u otro contenido entre las paradas y los botones. */
	children?: React.ReactNode;
}

/**
 * «Recorrido» de un pedido: las paradas como stepper y, debajo, los botones de contacto de la parada elegida
 * (la siguiente por defecto; se cambia tocando otra parada).
 */
export const RouteCard = ({ title = "Recorrido", steps, initial, contacts, children }: Props) => {
	const { colors } = useTheme();
	const next = steps.find((s) => !s.done)?.key ?? steps[steps.length - 1]?.key;
	const [selected, setSelected] = useState(initial ?? next);
	// Al hacerse una parada, los botones pasan a la siguiente.
	useEffect(() => setSelected(initial ?? next), [initial, next]);

	const contact = selected ? contacts?.[selected] : undefined;
	const hasButtons = !!contact && !!(contact.onRoute || contact.onCall || contact.onWhatsapp);
	return (
		<OrderCard title={title}>
			<RouteStepper steps={steps} selected={selected} onSelect={contacts ? setSelected : undefined} />
			{children}
			{hasButtons && (
				<>
					<View style={[styles.divider, { backgroundColor: colors.borderLight }]} />
					<ContactButtons {...contact} />
				</>
			)}
		</OrderCard>
	);
};

const styles = StyleSheet.create({
	divider: { height: StyleSheet.hairlineWidth },
});
