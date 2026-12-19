import { ComponentType, createContext, useContext } from "react";
import type { PinFieldProps } from "@coco/shared/components/LocationPinPicker";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";

/**
 * Mapa para marcar el punto de una dirección: lo provee la app que lo quiere en sus formularios (así las pantallas
 * compartidas no cargan Mapbox). Sin proveedor, el formulario de dirección es el de siempre.
 */
export const AddressMapContext = createContext<ComponentType<PinFieldProps> | null>(null);

/** El mapa, o null si la app no lo provee, está apagado en admin o falta el token. */
export const useAddressMap = () => {
	const PinField = useContext(AddressMapContext);
	const settings = usePlatformSettings("map_");
	return MAPBOX_TOKEN && settings?.map_enabled === 1 ? PinField : null;
};
