import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { mapStyle } from "@coco/shared/components/LocationPinPicker";
import { Camera, MapView, MarkerView } from "@coco/shared/native/mapbox";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight } from "@coco/shared/config/theme";
import type { GeoLocation } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import type { Prospect } from "@/api/admin";
import { STATUS } from "./prospects";

/** Mapa con un punto de color por lugar (el de borde oscuro es «aquí estás»). Encuadra al abrir y al cambiar `total`; filtrar no mueve la vista. */
export const ProspectsMap = ({
	places,
	total,
	here,
	names,
	onPress,
}: {
	places: Prospect[];
	/** Cuántos lugares hay guardados, sin filtrar. */
	total: number;
	here: GeoLocation | null;
	/** Con el nombre sobre cada punto (pantallas anchas). */
	names: boolean;
	onPress: (place: Prospect) => void;
}) => {
	const { colors, isDark } = useTheme();
	const camera = useRef<Camera>(null);
	const [ready, setReady] = useState(false);
	const fitted = useRef("");
	const key = `${total}-${!!here}`;

	const fit = useCallback(() => {
		const points = [...places.map((p) => p.location), ...(here ? [here] : [])];
		if (!points.length) return;
		fitted.current = key;
		if (points.length === 1) {
			camera.current?.setCamera({ centerCoordinate: [points[0].lng, points[0].lat], zoomLevel: 16, animationDuration: 0 });
			return;
		}
		const lngs = points.map((p) => p.lng);
		const lats = points.map((p) => p.lat);
		camera.current?.fitBounds([Math.max(...lngs), Math.max(...lats)], [Math.min(...lngs), Math.min(...lats)], 60, 0);
	}, [places, here, key]);

	useEffect(() => {
		if (ready && fitted.current !== key) fit();
	}, [ready, key, fit]);

	return (
		<View style={[styles.box, { borderColor: colors.borderLight }]}>
			<MapView style={styles.map} styleURL={mapStyle(isDark)} scaleBarEnabled={false} rotateEnabled={false} pitchEnabled={false} onDidFinishLoadingMap={() => setReady(true)}>
				<Camera ref={camera} defaultSettings={{ centerCoordinate: [-105.303, 21.954], zoomLevel: 13 }} />
				{here && (
					<MarkerView id="here" coordinate={[here.lng, here.lat]} allowOverlap>
						<View style={[styles.here, { borderColor: colors.textPrimaryLight, backgroundColor: colors.surfaceLight }]} />
					</MarkerView>
				)}
				{places.map((p) => (
					<MarkerView key={p.id} id={p.id} coordinate={[p.location.lng, p.location.lat]} allowOverlap>
						<TouchableOpacity style={styles.marker} onPress={() => onPress(p)} accessibilityRole="button" accessibilityLabel={`${p.name}, ${STATUS[p.status].label}`}>
							{names && (
								<Text style={[styles.name, { color: colors.textPrimaryLight, backgroundColor: colors.surfaceLight }]} numberOfLines={1}>
									{p.name}
								</Text>
							)}
							<View style={[styles.dot, { backgroundColor: STATUS[p.status].color, borderColor: colors.surfaceLight }]} />
							{/* El mismo alto que el nombre: el punto queda exactamente sobre el lugar. */}
							{names && <View style={styles.spacer} />}
						</TouchableOpacity>
					</MarkerView>
				))}
			</MapView>
		</View>
	);
};

const styles = StyleSheet.create({
	box: { flex: 1, minHeight: 260, borderWidth: 1, borderRadius: BorderRadius.lg, overflow: "hidden" },
	map: { flex: 1 },
	here: { width: 16, height: 16, borderRadius: 8, borderWidth: 4 },
	marker: { alignItems: "center", padding: 4 },
	dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 3 },
	name: { height: 20, lineHeight: 20, maxWidth: 160, paddingHorizontal: 6, borderRadius: 6, overflow: "hidden", fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	spacer: { height: 20 },
});
