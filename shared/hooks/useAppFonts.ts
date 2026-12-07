import { useFonts } from "expo-font";
import {
	Inter_400Regular,
	Inter_400Regular_Italic,
	Inter_500Medium,
	Inter_600SemiBold,
	Inter_700Bold,
	Inter_800ExtraBold,
	Inter_900Black,
} from "@expo-google-fonts/inter";

/** Carga la tipografía de Coco (Inter). Devuelve true cuando ya se puede dibujar texto. */
export const useAppFonts = () => {
	const [loaded, error] = useFonts({
		Inter_400Regular,
		Inter_400Regular_Italic,
		Inter_500Medium,
		Inter_600SemiBold,
		Inter_700Bold,
		Inter_800ExtraBold,
		Inter_900Black,
	});
	// Si falla la carga, se sigue con la fuente del sistema en vez de bloquear la app.
	return loaded || !!error;
};
