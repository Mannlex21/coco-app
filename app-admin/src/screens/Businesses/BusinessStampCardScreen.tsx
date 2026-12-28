import { StampCardScreen } from "@coco/shared/components/StampCardScreen";

/** Tarjeta de sellos de un negocio, editada por un administrador. */
export const BusinessStampCardScreen = ({ navigation, route }: any) => (
	<StampCardScreen businessId={route.params.id} businessName={route.params.name} onBack={() => navigation.goBack()} />
);
