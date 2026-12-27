import { createContext, useCallback, useRef } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { getFocusedRouteNameFromRoute, useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { HideBack } from "@coco/shared/components/ScreenHeader";
import { PAGE, PageColumn } from "@coco/shared/components/WideLayout";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";

// Cada sección es una pantalla que vuelve a dibujar el menú. En pantalla ancha cambian sin animación y el menú se
// queda donde iba, para que se vea que solo cambia lo de la derecha.

/** Opciones de una sección del menú (envuelven las propias de la pantalla). En teléfono no cambian nada. */
export const useSectionOptions = () => {
	const wide = useIsWide();
	return <P,>(base?: (props: P) => object) =>
		(props: P) => ({ ...base?.(props), ...(wide && { animation: "none" as const, presentation: "card" as const }) });
};

let menuOffset = 0;

/** Props del `ScrollView` del menú: en pantalla ancha conserva su posición al cambiar de sección. */
export const useMenuScroll = () => {
	const wide = useIsWide();
	const ref = useRef<ScrollViewInstance>(null);
	const restore = useCallback(() => ref.current?.scrollTo({ y: menuOffset, animated: false }), []);
	useFocusEffect(useCallback(() => void (wide && restore()), [wide, restore]));
	if (!wide) return {};
	return {
		ref,
		scrollEventThrottle: 16,
		onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
			menuOffset = e.nativeEvent.contentOffset.y;
		},
		onContentSizeChange: restore,
	};
};

/** La pantalla va al lado del menú: le queda la mitad de ancho y no debe partirse en dos columnas. */
export const InMenu = createContext(false);

/** Pantallas que ya muestran el menú. */
const sections = new Set<string>();

/** Se llegó desde el menú (otra sección o la pestaña). Desde Inicio o al confirmar un pedido la flecha se queda. */
const useCameFromMenu = () => {
	const navigation = useNavigation();
	// `path` solo lo trae la pantalla abierta por su dirección (recargar la página).
	const { key, path } = useRoute();
	sections.add(key);
	const routes = navigation.getState()?.routes ?? [];
	const previous = routes[routes.findIndex((r) => r.key === key) - 1];
	return !!path || (!!previous && (sections.has(previous.key) || ["Perfil", "Más"].includes(getFocusedRouteNameFromRoute(previous) ?? "")));
};

/** Perfil y sus secciones: centrado en tablet y, en pantalla ancha, con el menú a la izquierda. */
export const ProfileShell = ({ menu, onlyFromMenu, children }: {
	menu: React.ReactNode;
	/** Para pantallas que también se abren desde fuera de Perfil: ahí van solas, sin menú. */
	onlyFromMenu?: boolean;
	children: React.ReactNode;
}) => {
	const tablet = useIsTablet();
	const wide = useIsWide();
	const { colors } = useTheme();
	const fromMenu = useCameFromMenu();
	if (!tablet) return <>{children}</>;
	if (onlyFromMenu && !fromMenu) return <PageColumn max={PAGE.split}>{children}</PageColumn>;
	return (
		<PageColumn max={wide ? PAGE.split : PAGE.narrow}>
			<View style={[styles.flex, wide && styles.row]}>
				{wide && <View style={[styles.menu, { borderColor: colors.borderLight }]}>{menu}</View>}
				<View style={styles.flex}>
					<InMenu.Provider value={wide}>
						<HideBack.Provider value={wide && fromMenu}>{children}</HideBack.Provider>
					</InMenu.Provider>
				</View>
			</View>
		</PageColumn>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	row: { flexDirection: "row" },
	menu: { width: 380, borderRightWidth: StyleSheet.hairlineWidth },
});
