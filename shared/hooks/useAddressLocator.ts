import { createContext, useContext } from "react";
import type { GeocodedPlace } from "@coco/shared/utils/address";

/** Resultado de pedirle al teléfono dónde está. */
export type LocateResult =
	| { status: "ok"; place: GeocodedPlace; coords: { lat: number; lng: number } }
	/** Sin permiso de ubicación. `canAskAgain` false = hay que activarlo en los ajustes de la app. */
	| { status: "denied"; canAskAgain: boolean }
	/** El GPS del teléfono está apagado. */
	| { status: "disabled" }
	| { status: "error"; message: string };

export interface AddressLocator {
	/** `ask` false: no muestra el diálogo de permiso (solo usa el permiso si ya está concedido). */
	locate: (opts: { ask: boolean }) => Promise<LocateResult>;
	/** Abre los ajustes de la app para que el usuario active la ubicación. */
	openSettings: () => void;
}

/**
 * Localizador de direcciones: lo provee la app que usa la ubicación del teléfono (cliente, repartidor y negocio). Sin proveedor,
 * el formulario de dirección no ofrece rellenar con la ubicación.
 */
export const AddressLocatorContext = createContext<AddressLocator | null>(null);

export const useAddressLocator = () => useContext(AddressLocatorContext);
