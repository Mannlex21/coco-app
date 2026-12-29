import * as Location from "expo-location";

/**
 * Posición de ahora. En web `expo-location` acepta una guardada sin límite de edad (`maximumAge: Infinity`) y un pin
 * nuevo caía donde estaba el anterior; en la app nativa la opción se ignora.
 */
export const currentPosition = (accuracy: Location.Accuracy) =>
	Location.getCurrentPositionAsync({ accuracy, maximumAge: 10_000 } as Location.LocationOptions);
