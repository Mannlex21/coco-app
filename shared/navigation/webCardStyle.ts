import { Platform, type ViewStyle } from "react-native";

/**
 * `cardStyle` de los stacks. En web, `@react-navigation/stack` deja que una pantalla completa crezca para que haga
 * scroll el documento; Expo lo bloquea (`body { overflow: hidden }`) y la pantalla se quedaba sin scroll.
 */
export const webCardStyle: ViewStyle | undefined =
	Platform.OS === "web" ? { flex: 1, minHeight: 0, overflow: "hidden" } : undefined;
