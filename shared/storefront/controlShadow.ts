import type { ViewStyle } from "react-native";
import type { useTheme } from "@coco/shared/hooks/useTheme";

/** Sombra suave del botón «+» / contador sobre la imagen del producto, para que contraste con cualquier foto. */
export const controlShadow = (colors: ReturnType<typeof useTheme>["colors"]): ViewStyle => ({
	shadowColor: colors.shadow,
	shadowOffset: { width: 0, height: 1 },
	shadowOpacity: 0.18,
	shadowRadius: 2,
	elevation: 2,
});
