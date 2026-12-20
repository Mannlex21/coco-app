// No se exporta desde components/index: solo las apps que tienen @rnmapbox/maps pueden importarlo.
import { useEffect, useRef, useState } from "react";
import { Modal, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Camera, MapView, MarkerView } from "@coco/shared/native/mapbox";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { mapStyle } from "@coco/shared/components/LocationPinPicker";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { GeoLocation } from "@coco/shared/core/entities";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";
import { isValidGeo } from "@coco/shared/utils/maps";

/** Sin un punto nuevo en este tiempo se avisa (la precisión baja manda cada 60 s). */
const STALE_MS = 3 * 60_000;

interface Props {
	driverId: string;
	pickup?: Partial<GeoLocation> | null;
	destination?: Partial<GeoLocation> | null;
}

/** Recogida, destino y repartidor en vivo. No dibuja nada con el mapa apagado en admin o sin token. */
export const OrderTrackingMap = (props: Props) => {
	const settings = usePlatformSettings("map_");
	if (!MAPBOX_TOKEN || settings?.map_enabled !== 1) return null;
	return <Tracking key={props.driverId} {...props} />;
};

/** Posición del repartidor que se desliza hacia cada punto nuevo en vez de saltar. */
const useDriverPosition = (driverId: string) => {
	const supabase = useSupabaseContext();
	const [shown, setShown] = useState<GeoLocation | null>(null);
	const current = useRef<GeoLocation | null>(null);
	/** Hora del último punto que mandó el repartidor. */
	const [sentAt, setSentAt] = useState(0);
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);

	useEffect(() => {
		let cancelled = false;
		let animation: ReturnType<typeof setInterval> | undefined;
		let lastAt = Date.now();

		const show = (at: GeoLocation) => {
			current.current = at;
			setShown(at);
		};
		const moveTo = (to: GeoLocation) => {
			clearInterval(animation);
			const from = current.current;
			const start = Date.now();
			const duration = Math.min(Math.max(start - lastAt, 1000), 10_000);
			lastAt = start;
			if (!from) return show(to);
			animation = setInterval(() => {
				const t = Math.min((Date.now() - start) / duration, 1);
				show({ lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t });
				if (t === 1) clearInterval(animation);
			}, 100);
		};
		// El reloj del teléfono puede ir atrasado o adelantado respecto al servidor: nunca se toma como futuro.
		const stamp = (at?: string) => at && setSentAt(Math.min(Date.parse(at), Date.now()));
		const load = () =>
			supabase
				.from("driver_current_location")
				.select("lat, lng, updated_at")
				.eq("driver_id", driverId)
				.maybeSingle()
				.then(({ data }) => {
					if (cancelled || !data) return;
					stamp(data.updated_at);
					moveTo({ lat: data.lat, lng: data.lng });
				});
		void load();
		// Por si se pierde un aviso en vivo (red móvil).
		const poll = setInterval(() => void load(), 60_000);
		const channel = supabase
			.channel(`driver-location-${driverId}-${Math.random().toString(36).slice(2)}`)
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: "driver_current_location", filter: `driver_id=eq.${driverId}` },
				(payload) => {
					const row = payload.new as { lat?: number; lng?: number; updated_at?: string };
					stamp(row.updated_at);
					if (typeof row.lat === "number" && typeof row.lng === "number") moveTo({ lat: row.lat, lng: row.lng });
				},
			)
			.subscribe();
		return () => {
			cancelled = true;
			clearInterval(animation);
			clearInterval(poll);
			void supabase.removeChannel(channel);
		};
	}, [supabase, driverId]);

	return { driver: shown, stale: !!shown && now - sentAt > STALE_MS };
};

const Tracking = ({ driverId, pickup, destination }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const position = useDriverPosition(driverId);
	const [full, setFull] = useState(false);
	const close = () => setFull(false);
	const view = { ...position, pickup, destination };

	if (![pickup, destination, position.driver].some(isValidGeo)) {
		return <Text style={[styles.waiting, { color: colors.textSecondaryLight }]}>Esperando la ubicación del repartidor…</Text>;
	}

	return (
		<View>
			<TrackingView {...view} style={[styles.box, { borderColor: colors.borderLight }]} />
			<TouchableOpacity style={[styles.expand, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]} onPress={() => setFull(true)} accessibilityRole="button">
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>Ampliar mapa</Text>
			</TouchableOpacity>
			<Modal visible={full} animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
				<View style={[styles.full, { backgroundColor: colors.backgroundLight, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
					<ScreenHeader title="Repartidor" onBack={close} />
					<TrackingView {...view} style={styles.full} />
				</View>
			</Modal>
		</View>
	);
};

type ViewProps = Pick<Props, "pickup" | "destination"> & {
	driver: GeoLocation | null;
	stale: boolean;
	style: StyleProp<ViewStyle>;
};

/** El mapa en sí, con su propia cámara: se usa en el detalle del pedido y a pantalla completa. */
const TrackingView = ({ driver, stale, pickup, destination, style }: ViewProps) => {
	const { colors, isDark } = useTheme();
	const camera = useRef<Camera>(null);
	const points = [pickup, destination, driver].filter(isValidGeo);
	const [ready, setReady] = useState(false);
	const hasDriver = !!driver;

	// Encuadra al abrir y cuando aparece el repartidor; después la persona mueve el mapa a gusto.
	useEffect(() => {
		if (!ready || points.length === 0) return;
		const lats = points.map((p) => p.lat);
		const lngs = points.map((p) => p.lng);
		if (points.length === 1) {
			camera.current?.setCamera({ centerCoordinate: [lngs[0], lats[0]], zoomLevel: 15, animationDuration: 0 });
		} else {
			camera.current?.fitBounds(
				[Math.max(...lngs), Math.max(...lats)],
				[Math.min(...lngs), Math.min(...lats)],
				50,
				400,
			);
		}
		// Solo al montar el mapa y al aparecer el repartidor.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ready, hasDriver]);

	// Un solo tono: el repartidor relleno y los puntos fijos en contorno.
	const ink = colors.textPrimaryLight;
	const paper = colors.backgroundLight;
	const marker = (at: Partial<GeoLocation> | null | undefined, icon: React.ReactNode, fill: string) =>
		isValidGeo(at) && (
			<MarkerView coordinate={[at.lng, at.lat]} allowOverlap>
				<View style={[styles.marker, { backgroundColor: fill, borderColor: ink }]}>{icon}</View>
			</MarkerView>
		);

	return (
		<View style={style}>
			<MapView
				style={styles.map}
				styleURL={mapStyle(isDark)}
				scaleBarEnabled={false}
				rotateEnabled={false}
				pitchEnabled={false}
				requestDisallowInterceptTouchEvent
				onDidFinishLoadingMap={() => setReady(true)}
			>
				<Camera ref={camera} defaultSettings={{ centerCoordinate: [points[0].lng, points[0].lat], zoomLevel: 14 }} />
				{marker(pickup, <Ionicons name="storefront-outline" size={16} color={ink} />, paper)}
				{marker(destination, <Ionicons name="home-outline" size={16} color={ink} />, paper)}
				{marker(driver, <MaterialCommunityIcons name="motorbike" size={20} color={paper} />, ink)}
			</MapView>
			{(!driver || stale) && (
				<View pointerEvents="none" style={[styles.notice, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]}>
					<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.sm }}>Sin ubicación reciente del repartidor</Text>
				</View>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	box: { height: 240, borderWidth: 1, borderRadius: BorderRadius.md, overflow: "hidden" },
	map: { flex: 1 },
	full: { flex: 1 },
	expand: { position: "absolute", bottom: Spacing.sm, alignSelf: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: 999, borderWidth: 1 },
	marker: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
	waiting: { fontSize: FontSize.sm },
	notice: { position: "absolute", top: 8, alignSelf: "center", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
});
