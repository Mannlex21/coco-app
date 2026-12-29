import { createContext, useContext } from "react";
import { Platform } from "react-native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { Colors } from "@coco/shared/config/theme";

// En web hay que avisarle al navegador que la página es oscura, o pinta las barras de desplazamiento en claro.
if (Platform.OS === "web" && typeof document !== "undefined") {
	const paint = (mode: string) => {
		document.documentElement.style.colorScheme = mode === "dark" ? "dark" : "light";
	};
	paint(useAppStore.getState().themeMode);
	useAppStore.subscribe((s) => paint(s.themeMode));
}

// Admin usa grafito como color de app: sobre él va la letra de los fondos fuertes.
const forAdmin = (c: typeof Colors.light) => ({ ...c, textOnPrimary: c.textOnStrong });
const AdminColors = { light: forAdmin(Colors.light), dark: forAdmin(Colors.dark) };

/** Una pantalla con su propio tema (la de cocina) lo impone aquí sin tocar el de la app. */
export const ForcedTheme = createContext<"light" | "dark" | null>(null);

export const useTheme = () => {
	const { themeMode, setThemeMode, appRole } = useAppStore();
	const isDark = (useContext(ForcedTheme) ?? themeMode) === "dark";
	const toggleTheme = () => {
		setThemeMode(isDark ? "light" : "dark");
	};

	const colors = (appRole === "admin" ? AdminColors : Colors)[isDark ? "dark" : "light"];

	return {
		colors,
		isDark,
		toggleTheme,
	};
};
