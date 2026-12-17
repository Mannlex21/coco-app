import { useState } from "react";
import { FlatList, Modal, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";

const MAX_ZOOM = 4;
const TAP_ZOOM = 2.5;

/** Fotos a pantalla completa: se deslizan entre sí y se amplían con dos dedos o doble toque. */
export const ImageViewer = ({ images, start, onClose }: { images: string[]; start: number; onClose: () => void }) => {
	const { width, height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const [index, setIndex] = useState(start);
	// Ampliada, el dedo mueve la foto en vez de pasar a la siguiente.
	const [zoomed, setZoomed] = useState(false);

	return (
		<Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
			<GestureHandlerRootView style={styles.root}>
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
						<ZoomableImage uri={item} width={width} height={height} zoomed={zoomed} onZoomChange={setZoomed} />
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
			</GestureHandlerRootView>
		</Modal>
	);
};

const ZoomableImage = ({ uri, width, height, zoomed, onZoomChange }: {
	uri: string;
	width: number;
	height: number;
	zoomed: boolean;
	onZoomChange: (zoomed: boolean) => void;
}) => {
	const scale = useSharedValue(1);
	const x = useSharedValue(0);
	const y = useSharedValue(0);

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
	const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
	const animated = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }] }));

	return (
		<GestureDetector gesture={gesture}>
			<View style={{ width, height, overflow: "hidden" }}>
				<Animated.Image source={{ uri }} style={[{ width, height }, animated]} resizeMode="contain" />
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
