/// <reference types="expo/types" />
// Web: las piezas de `@rnmapbox/maps` que usa Coco, sobre `mapbox-gl`. Misma interfaz, para no tocar las pantallas.
// Se usa la 2.x porque es la que `@rnmapbox/maps` admite como dependencia.
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import {
	createContext,
	forwardRef,
	useContext,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
	useState,
	type MutableRefObject,
	type ReactNode,
} from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { createPortal } from "react-dom";

type Point = [number, number];
interface CameraStop {
	centerCoordinate?: Point;
	zoomLevel?: number;
}

interface MapContextValue {
	/** El mapa en cuanto existe: lo usa la cámara, que se llama desde fuera. */
	map: MutableRefObject<mapboxgl.Map | null>;
	/** Encuadre inicial que deja `Camera` antes de que el mapa se cree. */
	initial: MutableRefObject<CameraStop>;
	/** El mismo mapa cuando su estilo ya cargó: hasta entonces no admite fuentes ni capas. */
	loaded: mapboxgl.Map | null;
}

const MapContext = createContext<MapContextValue | null>(null);
const SourceContext = createContext<{ map: mapboxgl.Map; id: string } | null>(null);

interface MapViewProps {
	style?: StyleProp<ViewStyle>;
	styleURL: string;
	scrollEnabled?: boolean;
	zoomEnabled?: boolean;
	children?: ReactNode;
	onDidFinishLoadingMap?: () => void;
	onCameraChanged?: (state: { gestures: { isGestureActive: boolean } }) => void;
	onMapIdle?: (state: { properties: { center: Point } }) => void;
}

const WebMapView = (props: MapViewProps) => {
	const { style, styleURL, scrollEnabled = true, zoomEnabled = true, children } = props;
	const container = useRef<HTMLDivElement>(null);
	const map = useRef<mapboxgl.Map | null>(null);
	const initial = useRef<CameraStop>({});
	const [loaded, setLoaded] = useState<mapboxgl.Map | null>(null);
	// Los avisos se leen de aquí para no recrear el mapa cuando cambian.
	const handlers = useRef(props);
	handlers.current = props;

	useLayoutEffect(() => {
		const node = container.current;
		if (!node) return;
		// Al cambiar de estilo (modo claro u oscuro) se crea de nuevo, donde estaba.
		const created = new mapboxgl.Map({
			container: node,
			style: styleURL,
			center: initial.current.centerCoordinate ?? [-102.5, 23.6],
			zoom: initial.current.zoomLevel ?? 4,
			dragRotate: false,
			pitchWithRotate: false,
		});
		map.current = created;
		created.on("load", () => {
			setLoaded(created);
			handlers.current.onDidFinishLoadingMap?.();
		});
		// Solo lo que mueve la persona trae `originalEvent`.
		created.on("movestart", (e: { originalEvent?: unknown }) =>
			handlers.current.onCameraChanged?.({ gestures: { isGestureActive: !!e.originalEvent } }),
		);
		created.on("moveend", () => {
			const { lng, lat } = created.getCenter();
			handlers.current.onMapIdle?.({ properties: { center: [lng, lat] } });
		});
		// El mapa mide su caja al crearse; dentro de un modal que se desliza hay que volver a medir.
		const resize = new ResizeObserver(() => created.resize());
		resize.observe(node);
		return () => {
			resize.disconnect();
			const { lng, lat } = created.getCenter();
			initial.current = { centerCoordinate: [lng, lat], zoomLevel: created.getZoom() };
			map.current = null;
			setLoaded(null);
			created.remove();
		};
	}, [styleURL]);

	useEffect(() => {
		const current = map.current;
		if (!current) return;
		for (const control of [current.dragPan]) control[scrollEnabled ? "enable" : "disable"]();
		for (const control of [current.scrollZoom, current.doubleClickZoom, current.touchZoomRotate, current.boxZoom])
			control[zoomEnabled ? "enable" : "disable"]();
		current.touchZoomRotate.disableRotation();
	}, [scrollEnabled, zoomEnabled, styleURL]);

	return (
		<MapContext.Provider value={{ map, initial, loaded }}>
			<View style={style}>
				<div ref={container} style={{ position: "absolute", inset: 0 }} />
				{children}
			</View>
		</MapContext.Provider>
	);
};

const WebCamera = forwardRef<unknown, { defaultSettings?: CameraStop }>(({ defaultSettings }, ref) => {
	const context = useContext(MapContext);
	useLayoutEffect(() => {
		// Solo el encuadre inicial, como el mapa nativo.
		if (context && defaultSettings) context.initial.current = defaultSettings;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	useImperativeHandle(ref, () => ({
		setCamera: ({ centerCoordinate, zoomLevel, animationDuration = 0 }: CameraStop & { animationDuration?: number }) => {
			context?.map.current?.easeTo({
				...(centerCoordinate && { center: centerCoordinate }),
				...(zoomLevel != null && { zoom: zoomLevel }),
				duration: animationDuration,
			});
		},
		fitBounds: (ne: Point, sw: Point, padding: number | number[] = 0, duration = 0) => {
			// El mapa nativo recibe [arriba, derecha, abajo, izquierda]; el de web, un objeto.
			const box = Array.isArray(padding) ? { top: padding[0], right: padding[1], bottom: padding[2], left: padding[3] } : padding;
			context?.map.current?.fitBounds([sw, ne], { padding: box, duration });
		},
	}));
	return null;
});
WebCamera.displayName = "WebCamera";

/** Vista de React colocada en una coordenada. */
const WebMarkerView = ({ coordinate, children }: { coordinate: Point; children: ReactNode }) => {
	const map = useContext(MapContext)?.loaded;
	const [element] = useState(() => document.createElement("div"));
	const marker = useRef<mapboxgl.Marker | null>(null);
	const [lng, lat] = coordinate;
	useEffect(() => {
		if (!map) return;
		marker.current = new mapboxgl.Marker({ element }).setLngLat([lng, lat]).addTo(map);
		return () => void marker.current?.remove();
		// La posición la mueve el efecto de abajo.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, element]);
	useEffect(() => void marker.current?.setLngLat([lng, lat]), [lng, lat]);
	return createPortal(children, element);
};

const WebShapeSource = ({ id, shape, children }: { id: string; shape: any; children?: ReactNode }) => {
	const context = useContext(MapContext);
	const map = context?.loaded;
	const [added, setAdded] = useState<mapboxgl.Map | null>(null);
	useEffect(() => {
		if (!map) return;
		map.addSource(id, { type: "geojson", data: shape });
		setAdded(map);
		return () => {
			setAdded(null);
			// Con el mapa ya quitado no queda nada que limpiar.
			if (context?.map.current !== map) return;
			for (const layer of map.getStyle().layers) if ("source" in layer && layer.source === id) map.removeLayer(layer.id);
			map.removeSource(id);
		};
		// Los datos los actualiza el efecto de abajo.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [map, id]);
	useEffect(() => {
		if (added && added === map && context?.map.current === map) (added.getSource(id) as mapboxgl.GeoJSONSource | undefined)?.setData(shape);
	}, [added, map, id, shape]);
	return added && added === map ? <SourceContext.Provider value={{ map: added, id }}>{children}</SourceContext.Provider> : null;
};

/** `lineColor` → `line-color`. Los extremos y uniones de línea van aparte en `mapbox-gl`. */
const layerStyle = (style: Record<string, unknown>) => {
	const paint: Record<string, unknown> = {};
	const layout: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(style)) {
		const name = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
		(name === "line-cap" || name === "line-join" ? layout : paint)[name] = value;
	}
	return { paint, layout };
};

const createLayer = (type: "fill" | "line") =>
	function WebLayer({ id, style }: { id: string; style: Record<string, unknown> }) {
		const source = useContext(SourceContext);
		const context = useContext(MapContext);
		const look = JSON.stringify(style);
		useEffect(() => {
			// Al cambiar de estilo, el mapa anterior ya está quitado cuando corre este efecto.
			if (!source || context?.map.current !== source.map) return;
			const { map } = source;
			map.addLayer({ id, type, source: source.id, ...layerStyle(JSON.parse(look)) } as mapboxgl.AnyLayer);
			return () => {
				if (context?.map.current === map && map.getLayer(id)) map.removeLayer(id);
			};
		}, [source?.map, source?.id, id, look]);
		return null;
	};

const web = {
	setAccessToken: async (token: string) => {
		mapboxgl.accessToken = token;
		return token;
	},
};

const real = {
	MapView: WebMapView,
	Camera: WebCamera,
	MarkerView: WebMarkerView,
	ShapeSource: WebShapeSource,
	FillLayer: createLayer("fill"),
	LineLayer: createLayer("line"),
} as unknown as typeof import("@rnmapbox/maps");

export default web;
export const { MapView, Camera, MarkerView, ShapeSource, FillLayer, LineLayer } = real;
export type Camera = import("@rnmapbox/maps").Camera;
