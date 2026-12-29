// No se exporta desde components/index: solo las apps que tienen @rnmapbox/maps pueden importarlo.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { currentPosition } from "@coco/shared/utils/location";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { Ionicons } from "@expo/vector-icons";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import Mapbox, { Camera, FillLayer, LineLayer, MapView, ShapeSource } from "@coco/shared/native/mapbox";
import * as Location from "expo-location";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { GeoLocation } from "@coco/shared/core/entities";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { AddressParts, zoneKeyOf } from "@coco/shared/utils/address";
import { findAddress, MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";
import { isValidGeo } from "@coco/shared/utils/maps";

if (MAPBOX_TOKEN) void Mapbox.setAccessToken(MAPBOX_TOKEN);

// Estilos propios de Mapbox Studio (mapbox://styles/usuario/id); sin ellos, los de Mapbox según el modo de la app.
const LIGHT_STYLE = process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL || "mapbox://styles/mapbox/light-v11";
const DARK_STYLE = process.env.EXPO_PUBLIC_MAPBOX_STYLE_URL_DARK || "mapbox://styles/mapbox/dark-v11";

export const mapStyle = (isDark: boolean) => (isDark ? DARK_STYLE : LIGHT_STYLE);

/** Sin zona ni pin todavía: el país entero. */
const MEXICO: GeoLocation = { lat: 23.6, lng: -102.5 };
/** Cuánto puede alejarse el pin del número que encontró el buscador sin que sea otra dirección. */
const RADIUS_M = 150;
/** Un resultado más lejos de la zona que esto es otra calle con el mismo nombre. */
const NEAR_ZONE_M = 20_000;
const M_PER_DEG = 111_320;

const distanceM = (a: GeoLocation, b: GeoLocation) =>
	Math.hypot((b.lat - a.lat) * M_PER_DEG, (b.lng - a.lng) * M_PER_DEG * Math.cos((a.lat * Math.PI) / 180));

const circle = (c: GeoLocation) => ({
	type: "Feature" as const,
	properties: {},
	geometry: {
		type: "Polygon" as const,
		coordinates: [
			Array.from({ length: 65 }, (_, i) => {
				const a = (i / 64) * 2 * Math.PI;
				return [
					c.lng + (RADIUS_M * Math.cos(a)) / (M_PER_DEG * Math.cos((c.lat * Math.PI) / 180)),
					c.lat + (RADIUS_M * Math.sin(a)) / M_PER_DEG,
				];
			}),
		],
	},
});

interface PinMapProps {
	/** Pin marcado; null si la dirección aún no tiene. */
	value: GeoLocation | null;
	/** Campos ya escritos: con ellos se enfoca el mapa. El mapa nunca los cambia. */
	parts: AddressParts;
	/** Solo cuando la persona marca el punto: mueve el mapa o usa su ubicación. */
	onChange: (location: GeoLocation) => void;
	/** Tamaño; sin él mide 300 de alto. */
	style?: StyleProp<ViewStyle>;
	/** Solo vista: no se mueve ni marca nada. */
	preview?: boolean;
	/** Texto bajo el mapa en vez de los de una dirección. */
	hint?: string;
}

/** Centro de la zona (mx_zones) de la dirección. */
const useZoneCenter = (zoneKey: string | null) => {
	const supabase = useSupabaseContext();
	const [center, setCenter] = useState<GeoLocation | null>(null);
	useEffect(() => {
		let cancelled = false;
		if (!zoneKey) return;
		supabase
			.from("mx_zones")
			.select("center_lat, center_lng")
			.eq("key", zoneKey)
			.maybeSingle()
			.then(({ data }) => {
				if (cancelled || data?.center_lat == null || data.center_lng == null) return;
				setCenter({ lat: data.center_lat, lng: data.center_lng });
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, zoneKey]);
	return center;
};

/** Lo que se busca para enfocar el mapa; vacío mientras faltan calle o municipio. */
const queryOf = (p: AddressParts) => {
	if (!p.street.trim() || !p.municipality) return "";
	const number = /\d/.test(p.extNumber) ? ` ${p.extNumber.trim()}` : "";
	return `${p.street.trim()}${number}, ${p.locality.trim()}, ${p.postalCode} ${p.municipality}, ${p.state}`;
};

/** Mapa con pin fijo al centro y «mi ubicación». */
const PinMap = ({ value, parts, onChange, style, preview, hint }: PinMapProps) => {
	const { colors, isDark } = useTheme();
	const accent = useRoleColor();
	const camera = useRef<Camera>(null);
	const dragged = useRef(false);
	const zoneCenter = useZoneCenter(zoneKeyOf(parts));
	/** Calle o número que encontró el buscador; no es el pin. */
	const [found, setFound] = useState<{ location: GeoLocation; isAddress: boolean } | null>(null);
	const [message, setMessage] = useState("");
	const [locating, setLocating] = useState(false);
	const pin = isValidGeo(value) ? value : null;
	const query = queryOf(parts);
	// El círculo solo aplica con número exacto, y no si el pin ya está fuera (p. ej. por «mi ubicación»).
	const anchor =
		found?.isAddress && /\d/.test(parts.extNumber) && (!pin || distanceM(found.location, pin) <= RADIUS_M + 1)
			? found.location
			: null;

	const moveTo = (to: GeoLocation, zoom?: number) =>
		camera.current?.setCamera({ centerCoordinate: [to.lng, to.lat], zoomLevel: zoom, animationDuration: 400 });

	useEffect(() => {
		if (!query) return;
		const abort = new AbortController();
		const wait = setTimeout(async () => {
			try {
				const result = await findAddress(query, { near: zoneCenter, signal: abort.signal });
				setFound(result && (!zoneCenter || distanceM(zoneCenter, result.location) < NEAR_ZONE_M) ? result : null);
			} catch {
				// Sin buscador el mapa se queda en la zona y el pin se mueve libre.
			}
		}, 800);
		return () => {
			clearTimeout(wait);
			abort.abort();
		};
	}, [query, zoneCenter]);

	// Enfoca lo encontrado o, si no, la zona; un pin ya marcado no se mueve.
	const target = found?.location ?? zoneCenter;
	// La vista previa sí sigue al pin: se marca en otra pantalla.
	useEffect(() => {
		if (preview && pin) moveTo(pin, 17);
		else if (target && !pin) moveTo(target, found ? 17 : 15);
		// Solo al cambiar el punto a enfocar.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [target?.lat, target?.lng, pin?.lat, pin?.lng]);

	const locate = async () => {
		setLocating(true);
		setMessage("");
		try {
			const { granted } = await Location.requestForegroundPermissionsAsync();
			if (!granted) return setMessage("Activa el permiso de ubicación en los ajustes del teléfono.");
			const { coords } = await currentPosition(Location.Accuracy.High);
			const here = { lat: coords.latitude, lng: coords.longitude };
			moveTo(here, 17);
			onChange(here);
		} catch {
			setMessage("No se pudo obtener tu ubicación. Revisa que el GPS esté encendido.");
		} finally {
			setLocating(false);
		}
	};

	const start = pin ?? target ?? MEXICO;

	return (
		<View style={[styles.container, style]}>
			<View
				pointerEvents={preview ? "none" : "auto"}
				style={[styles.mapBox, !style && styles.height, { borderColor: colors.borderLight }]}
			>
				<MapView
					style={styles.map}
					styleURL={mapStyle(isDark)}
					scaleBarEnabled={false}
					rotateEnabled={false}
					pitchEnabled={false}
					scrollEnabled={!preview}
					zoomEnabled={!preview}
					// Dentro de un formulario con scroll, arrastrar el mapa no debe mover la pantalla.
					requestDisallowInterceptTouchEvent={!preview}
					onCameraChanged={(state) => {
						if (!state.gestures.isGestureActive) return;
						dragged.current = true;
						if (message) setMessage("");
					}}
					onMapIdle={(state) => {
						// Sin que la persona lo mueva no hay pin: lo que encontró el buscador no se guarda.
						if (!dragged.current) return;
						dragged.current = false;
						const [lng, lat] = state.properties.center;
						const away = anchor ? distanceM(anchor, { lat, lng }) : 0;
						if (!anchor || away <= RADIUS_M) return onChange({ lat, lng });
						const k = RADIUS_M / away;
						const limit = { lat: anchor.lat + (lat - anchor.lat) * k, lng: anchor.lng + (lng - anchor.lng) * k };
						moveTo(limit);
						setMessage("Más lejos ya sería otra dirección. Si es otra, corrígela.");
						onChange(limit);
					}}
				>
					<Camera
						ref={camera}
						defaultSettings={{
							centerCoordinate: [start.lng, start.lat],
							zoomLevel: pin || found ? 17 : target ? 15 : 4,
						}}
					/>
					{anchor && !preview && (
						<ShapeSource id="radius" shape={circle(anchor)}>
							<FillLayer id="radiusFill" style={{ fillColor: accent, fillOpacity: 0.12 }} />
							<LineLayer id="radiusLine" style={{ lineColor: accent, lineWidth: 2 }} />
						</ShapeSource>
					)}
				</MapView>
				<View pointerEvents="none" style={styles.center}>
					<View style={[styles.pin, !pin && styles.pinEmpty]}>
						<View style={[styles.pinHead, { backgroundColor: colors.textPrimaryLight }]}>
							<View style={[styles.pinDot, { backgroundColor: colors.backgroundLight }]} />
						</View>
						<View style={[styles.pinStem, { backgroundColor: colors.textPrimaryLight }]} />
					</View>
				</View>
				{!preview && <TouchableOpacity
					style={[styles.locate, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]}
					onPress={() => void locate()}
					disabled={locating}
					accessibilityRole="button"
					accessibilityLabel="Usar mi ubicación actual"
				>
					{locating ? <ActivityIndicator color={accent} /> : <Ionicons name="locate" size={24} color={accent} />}
				</TouchableOpacity>}
			</View>
			{!preview && (
				<Text style={[styles.small, { color: colors.textSecondaryLight }]}>
					{message || hint || (pin ? "Punto marcado. La dirección no cambia." : "Mueve el mapa hasta poner el pin en tu puerta.")}
				</Text>
			)}
		</View>
	);
};

export type PinFieldProps = Pick<PinMapProps, "value" | "parts" | "onChange" | "hint"> & { disabled?: boolean; /** Alto de la vista (mide 200). */ height?: number };

/** Vista del mapa con «Editar pin», que abre el mapa completo. Si está activado lo decide quien lo usa (useAddressMap). */
export const PinField = ({ value, parts, onChange, disabled, height, hint }: PinFieldProps) => {
	const { colors } = useTheme();
	const insets = useWindowInsets();
	const [open, setOpen] = useState(false);
	/** Lo que se mueve en la pantalla de edición; solo cuenta al aceptar. */
	const [draft, setDraft] = useState(value);
	const close = () => setOpen(false);

	return (
		<View style={styles.field}>
			<PinMap value={value} parts={parts} onChange={onChange} preview style={[styles.preview, !!height && { height }]} />
			<TouchableOpacity
				style={[styles.editPin, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]}
				onPress={() => {
					setDraft(value);
					setOpen(true);
				}}
				disabled={disabled}
				accessibilityRole="button"
			>
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>
					{isValidGeo(value) ? "Editar pin" : "Poner pin"}
				</Text>
			</TouchableOpacity>
			<GatedModal visible={open} animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
				<View style={[styles.editor, { backgroundColor: colors.backgroundLight, paddingTop: insets.top }]}>
					<ScreenHeader title="Ajusta el pin" onBack={close} />
					<View style={[styles.editorBody, { paddingBottom: Math.max(insets.bottom, Spacing.md) }]}>
						<PinMap value={draft} parts={parts} onChange={setDraft} style={styles.editor} hint={hint} />
						<PrimaryButton
							title={isValidGeo(draft) ? "Aceptar" : "Mueve el pin"}
							disabled={!isValidGeo(draft)}
							onPress={() => {
								if (draft) onChange(draft);
								close();
							}}
						/>
					</View>
				</View>
			</GatedModal>
		</View>
	);
};

const styles = StyleSheet.create({
	// Mismo margen que los campos (InputField).
	field: { marginHorizontal: 5 },
	preview: { height: 200 },
	editPin: { position: "absolute", bottom: Spacing.sm, alignSelf: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: 999, borderWidth: 1 },
	editor: { flex: 1 },
	editorBody: { flex: 1, paddingHorizontal: Spacing.md, gap: Spacing.sm },
	container: { gap: Spacing.xs },
	mapBox: { flex: 1, borderWidth: 1, borderRadius: BorderRadius.md, overflow: "hidden" },
	height: { flex: 0, height: 300 },
	map: { flex: 1 },
	center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
	// La punta del pin queda en el centro del mapa.
	pin: { alignItems: "center", marginBottom: 42 },
	pinHead: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
	pinDot: { width: 8, height: 8, borderRadius: 4 },
	pinStem: { width: 4, height: 10 },
	pinEmpty: { opacity: 0.45 },
	small: { fontSize: FontSize.sm },
	locate: { position: "absolute", right: Spacing.sm, bottom: 40, width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", borderWidth: 1 },
});
