// No se exporta desde components/index: solo las apps que tienen @rnmapbox/maps pueden importarlo.
import { useEffect, useRef, useState } from "react";
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { GatedModal } from "@coco/shared/components/GatedModal";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Camera, LineLayer, MapView, MarkerView, ShapeSource } from "@coco/shared/native/mapbox";
import { useWindowInsets } from "@coco/shared/components/BottomInset";
import { mapStyle } from "@coco/shared/components/LocationPinPicker";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { GeoLocation, RouteSnapshot } from "@coco/shared/core/entities";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useRoadRoute } from "@coco/shared/hooks/useRoadRoute";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { IS_EXPO_GO } from "@coco/shared/native/expoGo";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";
import { isValidGeo } from "@coco/shared/utils/maps";

/** Sin un punto nuevo en este tiempo se avisa (la precisión baja manda cada 60 s). */
const STALE_MS = 3 * 60_000;

/** Parada de un mandado en el mapa. */
export interface MapStop {
	place: "client" | "place";
	done: boolean;
	location: Partial<GeoLocation> | null;
	/** «Mi ruta»: color del pedido al que pertenece la parada. */
	color?: string;
}

/** [lng, lat], como lo pide Mapbox. */
type Coordinate = [number, number];

/** Acercamiento del mapa cuando sigue al repartidor. */
const FOLLOW_ZOOM = 16;

/** Del recorrido solo se guardan los últimos puntos. */
const MAX_TRAIL = 600;
/** Un punto nuevo a menos de esto del anterior no se dibuja (el repartidor está parado). */
const MIN_TRAIL_STEP_DEG = 0.00008;

interface Props {
	driverId: string;
	/** Todas las paradas en orden (en un pedido a domicilio, el negocio y el cliente; en un mandado, las suyas). */
	stops?: MapStop[];
	/** Mandado: con él se dibuja también el camino que ya recorrió el repartidor. */
	orderId?: string;
}

/**
 * Repartidor en vivo y todas las paradas del pedido (las hechas con palomita) unidas por una línea que sigue las calles;
 * en un mandado, también el camino que ya recorrió el repartidor. Es el mismo mapa para cliente, negocio y repartidor.
 * No dibuja nada con el mapa apagado en admin o sin token.
 */
export const OrderTrackingMap = (props: Props) => {
	const settings = usePlatformSettings("map_");
	if (!MAPBOX_TOKEN || settings?.map_enabled !== 1) return null;
	return <Tracking key={props.driverId} {...props} />;
};

/** Posición del repartidor que se desliza hacia cada punto nuevo en vez de saltar. */
const useDriverPosition = (driverId?: string, orderId?: string) => {
	const supabase = useSupabaseContext();
	const [shown, setShown] = useState<GeoLocation | null>(null);
	const [trail, setTrail] = useState<Coordinate[]>([]);
	const current = useRef<GeoLocation | null>(null);
	/** Hora del último punto que mandó el repartidor. */
	const [sentAt, setSentAt] = useState(0);
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);

	useEffect(() => {
		if (!driverId) return;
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
		// Lo recorrido hasta ahora (la base); los puntos que llegan en vivo se le suman.
		const loadTrail = () =>
			orderId &&
			supabase.rpc("errand_trail", { p_order: orderId }).then(({ data }) => {
				if (!cancelled && Array.isArray(data)) setTrail((data as unknown as Coordinate[]).slice(-MAX_TRAIL));
			});
		const extendTrail = (lng: number, lat: number) =>
			orderId &&
			setTrail((all) => {
				const last = all.at(-1);
				if (last && Math.abs(last[0] - lng) < MIN_TRAIL_STEP_DEG && Math.abs(last[1] - lat) < MIN_TRAIL_STEP_DEG) return all;
				return [...all, [lng, lat] as Coordinate].slice(-MAX_TRAIL);
			});
		void load();
		void loadTrail();
		// Por si se pierde un aviso en vivo (red móvil).
		const poll = setInterval(() => {
			void load();
			void loadTrail();
		}, 60_000);
		const channel = supabase
			.channel(`driver-location-${driverId}-${Math.random().toString(36).slice(2)}`)
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: "driver_current_location", filter: `driver_id=eq.${driverId}` },
				(payload) => {
					const row = payload.new as { lat?: number; lng?: number; updated_at?: string };
					stamp(row.updated_at);
					if (typeof row.lat === "number" && typeof row.lng === "number") {
						moveTo({ lat: row.lat, lng: row.lng });
						extendTrail(row.lng, row.lat);
					}
				},
			)
			.subscribe();
		return () => {
			cancelled = true;
			clearInterval(animation);
			clearInterval(poll);
			void supabase.removeChannel(channel);
		};
	}, [supabase, driverId, orderId]);

	return { driver: shown, trail, stale: !!shown && now - sentAt > STALE_MS };
};

const Tracking = ({ driverId, stops, orderId }: Props) => {
	const { colors } = useTheme();
	const position = useDriverPosition(driverId, orderId);
	const view = { ...position, stops };

	if (![position.driver, ...(stops ?? []).map((s) => s.location)].some(isValidGeo)) {
		return <Text style={[styles.waiting, { color: colors.textSecondaryLight }]}>Esperando la ubicación del repartidor…</Text>;
	}

	return <ExpandableMap view={view} title="Repartidor" />;
};

interface LiveRouteProps {
	/** Sin él (aún no hay repartidor) solo se ven las paradas. */
	driverId?: string;
	stops: MapStop[];
	bottomInset: number;
	/** Lo que tapa arriba la barra de estado cuando el mapa pasa por debajo. */
	topInset?: number;
	/** Lo que tapa el panel lateral en pantalla ancha. */
	rightInset?: number;
}

/**
 * El mapa de «Mi ruta» y «Seguir mi pedido»: llena la pantalla, con un margen abajo para el panel que lo tapa. Sin mapa
 * (Expo Go, apagado en admin o sin puntos) queda un recuadro que lo dice.
 */
export const LiveRouteMap = (props: LiveRouteProps) => {
	const settings = usePlatformSettings("map_");
	const on = !IS_EXPO_GO && !!MAPBOX_TOKEN && settings?.map_enabled === 1;
	return on ? <FullRoute key={props.driverId ?? "waiting"} {...props} /> : <NoMap bottomInset={props.bottomInset} rightInset={props.rightInset} />;
};

const NoMap = ({ bottomInset, rightInset = 0 }: { bottomInset: number; rightInset?: number }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.full, styles.noMap, { backgroundColor: colors.inputBg, paddingBottom: bottomInset, paddingRight: rightInset }]}>
			<Ionicons name="map-outline" size={32} color={colors.textSecondaryLight} />
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				{IS_EXPO_GO ? "Mapa no disponible en Expo Go" : "Mapa no disponible"}
			</Text>
		</View>
	);
};

const FullRoute = ({ driverId, stops, bottomInset, topInset, rightInset }: LiveRouteProps) => {
	const position = useDriverPosition(driverId);
	if (![position.driver, ...stops.map((s) => s.location)].some(isValidGeo)) return <NoMap bottomInset={bottomInset} rightInset={rightInset} />;
	return <TrackingView {...position} stops={stops} interactive noDriver={!driverId} bottomInset={bottomInset} topInset={topInset} rightInset={rightInset} style={styles.full} />;
};

/** El mapa en el detalle del pedido con «Ampliar mapa», que lo abre a pantalla completa. */
const ExpandableMap = ({ view, title }: { view: Omit<ViewProps, "style">; title: string }) => {
	const { colors } = useTheme();
	const insets = useWindowInsets();
	const [full, setFull] = useState(false);
	const close = () => setFull(false);
	return (
		<View>
			<TrackingView {...view} interactive={false} style={[styles.box, { borderColor: colors.borderLight }]} />
			<TouchableOpacity style={[styles.expand, { backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]} onPress={() => setFull(true)} accessibilityRole="button">
				<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>Ampliar mapa</Text>
			</TouchableOpacity>
			<GatedModal visible={full} animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
				<View style={[styles.full, { backgroundColor: colors.backgroundLight, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
					<ScreenHeader title={title} onBack={close} />
					<TrackingView {...view} interactive style={styles.full} />
				</View>
			</GatedModal>
		</View>
	);
};

/** Recorrido de un pedido ya entregado (copia guardada al entregar): paradas y camino, sin repartidor en vivo. */
export const RouteSnapshotMap = ({ snapshot }: { snapshot: RouteSnapshot }) => {
	const settings = usePlatformSettings("map_");
	if (!MAPBOX_TOKEN || settings?.map_enabled !== 1) return null;
	const stops: MapStop[] = snapshot.stops.map((s) => ({ place: s.place, done: true, location: s.location }));
	if (snapshot.trail.length < 2 && !stops.some((s) => isValidGeo(s.location))) return null;
	return <ExpandableMap title="Recorrido" view={{ driver: null, trail: snapshot.trail, stale: false, history: true, stops }} />;
};

type ViewProps = Pick<Props, "stops"> & {
	driver: GeoLocation | null;
	trail: Coordinate[];
	stale: boolean;
	/** Recorrido ya terminado: sin aviso de «sin ubicación» y el encuadre incluye todo el camino. */
	history?: boolean;
	/** Con el mapa chico la persona no lo mueve (no estorba al desplazar la pantalla); a pantalla completa sí. */
	interactive?: boolean;
	style: StyleProp<ViewStyle>;
	/** Alto que tapa un panel sobre el mapa: el encuadre lo deja libre. */
	bottomInset?: number;
	/** Aún no hay repartidor: no se avisa que falta su ubicación. */
	noDriver?: boolean;
	topInset?: number;
	rightInset?: number;
};

/** Paradas con punto; las que caen en el mismo lugar (ida y vuelta al cliente) comparten una marca con todos sus números. */
const groupStops = (stops: MapStop[]) => {
	const groups = new Map<string, { at: GeoLocation; numbers: number[]; place: MapStop["place"]; done: boolean; color?: string }>();
	stops.forEach((stop, i) => {
		if (!isValidGeo(stop.location)) return;
		const at = { lat: stop.location.lat, lng: stop.location.lng };
		const key = `${at.lat.toFixed(5)},${at.lng.toFixed(5)}`;
		const group = groups.get(key);
		if (group) {
			group.numbers.push(i + 1);
			group.done &&= stop.done;
		} else {
			groups.set(key, { at, numbers: [i + 1], place: stop.place, done: stop.done, color: stop.color });
		}
	});
	return [...groups.values()];
};

/** El mapa en sí, con su propia cámara: se usa en el detalle del pedido y a pantalla completa. */
const TrackingView = ({ driver, trail, stale, history, interactive, stops, style, bottomInset = 0, topInset = 0, rightInset = 0, noDriver }: ViewProps) => {
	const { colors, isDark } = useTheme();
	const camera = useRef<Camera>(null);
	const route = groupStops(stops ?? []);
	const points = [driver, ...route.map((r) => r.at), ...(history ? trail.map(([lng, lat]) => ({ lat, lng })) : [])].filter(isValidGeo);
	const [ready, setReady] = useState(false);
	const hasDriver = !!driver;

	// Línea por calles entre las paradas; mientras llega, o si falla, la recta. En el historial no hay: solo se ve el camino real.
	const road = useRoadRoute(route.map((r): Coordinate => [r.at.lng, r.at.lat]), !history);
	const plan = history ? [] : road;
	const [follow, setFollow] = useState(false);

	// Encuadra la ruta completa al abrir, cuando aparece el repartidor y cuando llega la línea por calles; después la persona
	// mueve el mapa a gusto (el mapa chico no se mueve: siempre muestra todo).
	useEffect(() => {
		if (!ready || follow) return;
		const all = [...points.map((p): Coordinate => [p.lng, p.lat]), ...plan];
		if (all.length === 0) return;
		const lats = all.map((p) => p[1]);
		const lngs = all.map((p) => p[0]);
		if (all.length === 1) {
			camera.current?.setCamera({ centerCoordinate: [lngs[0], lats[0]], zoomLevel: 15, animationDuration: 0 });
		} else {
			camera.current?.fitBounds(
				[Math.max(...lngs), Math.max(...lats)],
				[Math.min(...lngs), Math.min(...lats)],
				bottomInset || rightInset ? [topInset + 60, rightInset + 50, bottomInset + 40, 50] : 50,
				400,
			);
		}
		// Solo al montar el mapa, al aparecer el repartidor y al cambiar la ruta.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ready, hasDriver, plan.length, follow, route.length, bottomInset, topInset, rightInset]);

	// «Seguir»: la cámara va con el repartidor mientras se mueve.
	const driverLng = driver?.lng;
	const driverLat = driver?.lat;
	useEffect(() => {
		if (!ready || !follow || driverLng == null || driverLat == null) return;
		camera.current?.setCamera({ centerCoordinate: [driverLng, driverLat], zoomLevel: FOLLOW_ZOOM, animationDuration: 600 });
	}, [ready, follow, driverLng, driverLat]);

	// Un solo tono: el repartidor relleno y los puntos fijos en contorno.
	const ink = colors.textPrimaryLight;
	const paper = colors.backgroundLight;
	// La parada que sigue (la primera sin hacer) lleva el borde grueso; la línea punteada une las paradas en orden.
	const next = route.find((r) => !r.done);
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
				scrollEnabled={!!interactive}
				zoomEnabled={!!interactive}
				requestDisallowInterceptTouchEvent
				onDidFinishLoadingMap={() => setReady(true)}
			>
				<Camera ref={camera} defaultSettings={{ centerCoordinate: [points[0].lng, points[0].lat], zoomLevel: 14 }} />
				{plan.length > 1 && (
					<ShapeSource id="plan" shape={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: plan } }}>
						<LineLayer id="planLine" style={{ lineColor: ink, lineWidth: 2, lineOpacity: 0.45, lineDasharray: [2, 2] }} />
					</ShapeSource>
				)}
				{trail.length > 1 && (
					<ShapeSource id="trail" shape={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: trail } }}>
						<LineLayer id="trailLine" style={{ lineColor: ink, lineWidth: 4, lineCap: "round", lineJoin: "round" }} />
					</ShapeSource>
				)}
				{route.map((r) => (
					<MarkerView key={r.numbers.join("-")} coordinate={[r.at.lng, r.at.lat]} allowOverlap>
						<View
							style={[
								styles.marker,
								{ backgroundColor: r.done ? colors.success : paper, borderColor: r.done ? colors.success : (r.color ?? ink) },
								r === next && styles.nextMarker,
								r.done && styles.doneMarker,
							]}
						>
							<Ionicons
								name={r.done ? "checkmark" : r.place === "client" ? "home-outline" : "storefront-outline"}
								size={r.done ? 20 : 16}
								color={r.done ? colors.textOnPrimary : ink}
							/>
							<View style={[styles.badge, { backgroundColor: r.color ?? ink }]}>
								<Text style={[styles.badgeText, { color: paper }]}>{r.numbers.join("·")}</Text>
							</View>
						</View>
					</MarkerView>
				))}
				{marker(driver, <MaterialCommunityIcons name="motorbike" size={20} color={paper} />, ink)}
			</MapView>
			{interactive && !!driver && (
				<TouchableOpacity
					style={[styles.follow, { top: topInset + Spacing.sm, right: rightInset + Spacing.sm, backgroundColor: follow ? ink : colors.surfaceLight, borderColor: colors.borderStrong }]}
					onPress={() => setFollow((v) => !v)}
					accessibilityRole="button"
					accessibilityLabel={follow ? "Dejar de seguir al repartidor" : "Seguir al repartidor"}
				>
					<Ionicons name={follow ? "navigate" : "navigate-outline"} size={18} color={follow ? paper : ink} />
					<Text style={{ color: follow ? paper : ink, fontWeight: FontWeight.semibold, fontSize: FontSize.sm }}>
						{follow ? "Siguiendo" : "Seguir"}
					</Text>
				</TouchableOpacity>
			)}
			{!history && !noDriver && (!driver || stale) && (
				<View pointerEvents="none" style={[styles.notice, { top: topInset + Spacing.sm, backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong }]}>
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
	noMap: { alignItems: "center", justifyContent: "center", gap: Spacing.sm },
	expand: { position: "absolute", bottom: Spacing.sm, alignSelf: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: 999, borderWidth: 1 },
	marker: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
	nextMarker: { borderWidth: 3 },
	doneMarker: { opacity: 0.6 },
	badge: { position: "absolute", top: -8, right: -8, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, alignItems: "center", justifyContent: "center" },
	badgeText: { fontSize: 10, fontWeight: FontWeight.bold },
	waiting: { fontSize: FontSize.sm },
	follow: { position: "absolute", top: Spacing.sm, right: Spacing.sm, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: 999, borderWidth: 1 },
	notice: { position: "absolute", top: 8, alignSelf: "center", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
});
