import { useState } from "react";
import { FlatList, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { Ionicons } from "@expo/vector-icons";
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useExclusiveGestures, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";

const MAX_ZOOM = 4;
const TAP_ZOOM = 2.5;
/** Cuánto (px) o qué tan rápido hay que deslizar hacia abajo para cerrar. */
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;

/** Fotos a pantalla completa: se deslizan entre sí, se amplían con dos dedos o doble toque y se cierran tocando lo oscuro o deslizando hacia abajo. */
export const ImageViewer = (props: ViewerProps) => (
	<GatedModal visible animationType="fade" onRequestClose={props.onClose} statusBarTranslucent navigationBarTranslucent>
		{/* Otra ventana: sus márgenes (barra de navegación) se miden aquí dentro, no con los de la pantalla. */}
		<SafeAreaProvider>
			<Viewer {...props} />
		</SafeAreaProvider>
	</GatedModal>
);

type ViewerProps = { images: string[]; start: number; onClose: () => void };

const Viewer = ({ images, start, onClose }: ViewerProps) => {
	const { width, height } = useWindowDimensions();
	const insets = useWindowInsets();
	const [index, setIndex] = useState(start);
	// Ampliada, el dedo mueve la foto en vez de pasar a la siguiente.
	const [zoomed, setZoomed] = useState(false);

	return (
		<GestureHandlerRootView style={styles.root}>
			<>
				<FlatList
					data={images}
					horizontal
					pagingEnabled
					scrollEnabled={!zoomed}
					initialScrollIndex={start}
					getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
					keyExtractor={(uri) => uri}
					showsHorizontalScrollIndicator={false}
					onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
					renderItem={({ item }) => (
						<ZoomableImage uri={item} width={width} height={height} zoomed={zoomed} onZoomChange={setZoomed} onClose={onClose} />
					)}
				/>
				<TouchableOpacity onPress={onClose} hitSlop={10} style={[styles.close, { top: insets.top + Spacing.sm }]} accessibilityRole="button" accessibilityLabel="Cerrar fotos">
					<Ionicons name="close" size={28} color="#fff" />
				</TouchableOpacity>
				{images.length > 1 && (
					<View style={[styles.counter, { bottom: insets.bottom + Spacing.md }]}>
						<Text style={styles.counterText}>{index + 1} de {images.length}</Text>
					</View>
				)}
			</>
		</GestureHandlerRootView>
	);
};

const ZoomableImage = ({ uri, width, height, zoomed, onZoomChange, onClose }: {
	uri: string;
	width: number;
	height: number;
	zoomed: boolean;
	onZoomChange: (zoomed: boolean) => void;
	onClose: () => void;
}) => {
	const scale = useSharedValue(1);
	const x = useSharedValue(0);
	const y = useSharedValue(0);
	/** Ancho / alto de la foto; 0 mientras carga. */
	const ratio = useSharedValue(0);

	// La foto nunca se arrastra más allá de lo que sobresale de la pantalla.
	const clamp = (value: number, size: number) => {
		"worklet";
		const limit = (size * (scale.value - 1)) / 2;
		return Math.min(limit, Math.max(-limit, value));
	};
	const settle = () => {
		"worklet";
		const isZoomed = scale.value > 1.01;
		if (!isZoomed) {
			scale.value = withTiming(1);
			x.value = withTiming(0);
			y.value = withTiming(0);
		}
		scheduleOnRN(onZoomChange, isZoomed);
	};

	const pinch = usePinchGesture({
		onUpdate: (e) => {
			"worklet";
			scale.value = Math.min(MAX_ZOOM, Math.max(1, scale.value * e.scaleChange));
			x.value = clamp(x.value, width);
			y.value = clamp(y.value, height);
		},
		onDeactivate: settle,
	});
	const pan = usePanGesture({
		enabled: zoomed,
		onUpdate: (e) => {
			"worklet";
			x.value = clamp(x.value + e.changeX, width);
			y.value = clamp(y.value + e.changeY, height);
		},
	});
	// Deslizar hacia abajo cierra; de lado sigue siendo para cambiar de foto.
	const dismiss = usePanGesture({
		enabled: !zoomed,
		maxPointers: 1,
		activeOffsetY: 20,
		failOffsetX: [-20, 20],
		onUpdate: (e) => {
			"worklet";
			y.value = Math.max(0, e.translationY);
		},
		onDeactivate: (e) => {
			"worklet";
			if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) scheduleOnRN(onClose);
			else y.value = withTiming(0);
		},
	});
	const doubleTap = useTapGesture({
		numberOfTaps: 2,
		onActivate: () => {
			"worklet";
			const next = scale.value > 1.01 ? 1 : TAP_ZOOM;
			scale.value = withTiming(next);
			x.value = withTiming(0);
			y.value = withTiming(0);
			scheduleOnRN(onZoomChange, next > 1);
		},
	});
	// Un toque en las franjas que la foto no ocupa cierra. Ampliada no: ahí el dedo está explorando la foto.
	const tap = useTapGesture({
		onActivate: (e) => {
			"worklet";
			if (scale.value > 1.01 || !ratio.value) return;
			const photoW = Math.min(width, height * ratio.value);
			const outside = Math.abs(e.x - width / 2) > photoW / 2 || Math.abs(e.y - height / 2) > photoW / ratio.value / 2;
			if (outside) scheduleOnRN(onClose);
		},
	});
	// El toque sencillo espera a saber que no era doble.
	const taps = useExclusiveGestures(doubleTap, tap);
	const gesture = useSimultaneousGestures(pinch, pan, dismiss, taps);
	const animated = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));

	return (
		<GestureDetector gesture={gesture}>
			<View style={{ width, height, overflow: "hidden" }}>
				<Animated.Image
					source={{ uri }}
					style={[{ width, height }, animated]}
					resizeMode="contain"
					onLoad={(e) => (ratio.value = e.nativeEvent.source.width / e.nativeEvent.source.height)}
				/>
			</View>
		</GestureDetector>
	);
};

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: "#000" },
	close: { position: "absolute", right: Spacing.md },
	counter: { position: "absolute", alignSelf: "center" },
	counterText: { color: "#fff", fontSize: FontSize.md, fontWeight: FontWeight.semibold },
});
