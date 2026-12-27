// Borde de abajo en tablet: la barra de Android o el indicador de iPad se reservan una sola vez, en la raíz, para que
// ninguna pantalla quede tapada. En teléfono no cambia nada: cada pantalla sigue rellenando lo suyo.
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

const Reserved = createContext(0);

/** Va una vez en cada `App.tsx`, dentro del `SafeAreaView` raíz. */
export const BottomInset = ({ children }: { children: ReactNode }) => {
	const insets = useSafeAreaInsets();
	const reserved = useIsTablet() ? insets.bottom : 0;
	const { colors } = useTheme();
	const inside = useMemo(() => (reserved ? { ...insets, bottom: 0 } : insets), [insets, reserved]);
	return (
		<Reserved.Provider value={reserved}>
			<SafeAreaInsetsContext.Provider value={inside}>
				<View style={{ flex: 1, paddingBottom: reserved, backgroundColor: colors.backgroundLight }}>{children}</View>
			</SafeAreaInsetsContext.Provider>
		</Reserved.Provider>
	);
};

/**
 * Márgenes de la ventana completa. Para lo que se dibuja en un modal (queda fuera de lo reservado) o se mide contra la
 * pantalla; dentro de una pantalla normal se usa `useSafeAreaInsets`.
 */
export const useWindowInsets = () => {
	const insets = useSafeAreaInsets();
	const reserved = useContext(Reserved);
	return reserved ? { ...insets, bottom: insets.bottom + reserved } : insets;
};
