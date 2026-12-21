import { OrderCard } from "@coco/shared/components/order/OrderCard";
import { RouteStepper, type RouteStep } from "@coco/shared/components/order/RouteStepper";

interface Props {
	title?: string;
	steps: RouteStep[];
	/** Mapa u otro contenido bajo las paradas. */
	children?: React.ReactNode;
}

/** «Recorrido» de un pedido: las paradas como stepper y, debajo, el mapa. Los botones de contacto van en las tarjetas de cada persona. */
export const RouteCard = ({ title = "Recorrido", steps, children }: Props) => (
	<OrderCard title={title}>
		<RouteStepper steps={steps} />
		{children}
	</OrderCard>
);
