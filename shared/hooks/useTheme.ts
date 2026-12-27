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

export const useTheme = () => {
	const { themeMode, setThemeMode } = useAppStore();
	const isDark = themeMode === "dark";
	const toggleTheme = () => {
		setThemeMode(isDark ? "light" : "dark");
	};

	const colors = isDark ? Colors.dark : Colors.light;

	return {
		colors,
		isDark,
		toggleTheme,
	};
};
