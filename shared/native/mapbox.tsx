// `@rnmapbox/maps` no existe en Expo Go: ahí se usa un recuadro gris con las mismas piezas. Los mapas importan de aquí.
import { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { IS_EXPO_GO } from "./expoGo";

type Point = [number, number];
type Center = { current: Point };

const CenterContext = createContext<Center | null>(null);

interface StubMapProps {
	style?: StyleProp<ViewStyle>;
	children?: ReactNode;
	onDidFinishLoadingMap?: () => void;
	onCameraChanged?: (state: any) => void;
	onMapIdle?: (state: any) => void;
}

/** Tocarlo hace de «arrastrar el mapa», para poder probar el flujo del pin. */
const StubMap = ({ style, children, onDidFinishLoadingMap, onCameraChanged, onMapIdle }: StubMapProps) => {
	const { colors } = useTheme();
	const center = useRef<Point>([0, 0]);
	// Se avisa después de montar la cámara, como el mapa real.
	useEffect(() => {
		onDidFinishLoadingMap?.();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	const press = () => {
		onCameraChanged?.({ gestures: { isGestureActive: true } });
		onMapIdle?.({ properties: { center: center.current } });
	};
	return (
		<CenterContext.Provider value={center}>
			<Pressable style={[style, styles.box, { backgroundColor: colors.inputBg }]} onPress={press}>
				<Ionicons name="map-outline" size={28} color={colors.textSecondaryLight} />
				<Text style={[styles.text, { color: colors.textSecondaryLight }]}>
					Mapa no disponible en Expo Go{onMapIdle ? "\nToca para marcar un punto de prueba" : ""}
				</Text>
				{children}
			</Pressable>
		</CenterContext.Provider>
	);
};

const StubCamera = forwardRef<unknown, { defaultSettings?: { centerCoordinate?: Point } }>(({ defaultSettings }, ref) => {
	const center = useContext(CenterContext);
	useEffect(() => {
		if (center && defaultSettings?.centerCoordinate) center.current = defaultSettings.centerCoordinate;
		// Solo el punto inicial, como el mapa real.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	useImperativeHandle(ref, () => ({
		setCamera: ({ centerCoordinate }: { centerCoordinate?: Point }) => {
			if (center && centerCoordinate) center.current = centerCoordinate;
		},
		fitBounds: () => {},
	}));
	return null;
});
StubCamera.displayName = "StubCamera";

const Nothing = () => null;

const real: typeof import("@rnmapbox/maps") = IS_EXPO_GO
	? ({
			default: { setAccessToken: async () => null },
			MapView: StubMap,
			Camera: StubCamera,
			MarkerView: Nothing,
			ShapeSource: Nothing,
			FillLayer: Nothing,
			LineLayer: Nothing,
		} as any)
	: require("@rnmapbox/maps");

export default real.default;
export const { MapView, Camera, MarkerView, ShapeSource, FillLayer, LineLayer } = real;
export type Camera = import("@rnmapbox/maps").Camera;

const styles = StyleSheet.create({
	box: { alignItems: "center", justifyContent: "center", gap: Spacing.xs, padding: Spacing.md },
	text: { fontSize: FontSize.sm, textAlign: "center" },
});
