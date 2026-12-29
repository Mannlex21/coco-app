import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { currentPosition } from "@coco/shared/utils/location";
import { PrimaryButton } from "@coco/shared/components";
import { Chip } from "@coco/shared/components/Chip";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { GeoLocation } from "@coco/shared/core/entities";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";
import { kmBetween } from "@coco/shared/utils/maps";
import { listProspects, type Prospect, type ProspectStatus } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { Body, Card, Empty, ErrorState, ListSearch, Loading, matches, Row, StackScreen } from "@/components/ui";
import { STATUS, STATUSES } from "./prospects";
import { ProspectsMap } from "./ProspectsMap";

/** Desde este ancho la lista y el mapa van juntos. */
const MIN_WIDE = 900;

const distance = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(1)} km`);

export const ProspectsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { bottom } = useSafeAreaInsets();
	const { width } = useWindowDimensions();
	const wide = useIsTablet() && width >= MIN_WIDE;
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listProspects, []);
	const [tab, setTab] = useState<"map" | "list">("map");
	const [status, setStatus] = useState<ProspectStatus | null>(null);
	const [category, setCategory] = useState<string | null>(null);
	const [query, setQuery] = useState("");
	const [here, setHere] = useState<GeoLocation | null>(null);

	useEffect(() => {
		(async () => {
			const { granted } = await Location.requestForegroundPermissionsAsync();
			if (!granted) return;
			const { coords } = await currentPosition(Location.Accuracy.Balanced);
			setHere({ lat: coords.latitude, lng: coords.longitude });
		})().catch(() => {}); // Sin ubicación la lista queda en el orden de captura.
	}, []);

	const places = data?.places ?? [];
	const giro = (id: string) => data?.categories.find((c) => c.id === id)?.label ?? id;
	const count = (s: ProspectStatus) => places.filter((p) => p.status === s).length;
	const hasMap = !!MAPBOX_TOKEN;
	const view = hasMap ? tab : "list";
	// En el teléfono, el buscador y el giro solo se ven en la lista: en el mapa no filtran a escondidas.
	const searching = wide || view === "list";
	const found = places.filter(
		(p) => (!status || p.status === status) && (!searching || ((!category || p.category_id === category) && matches(query, p.name, p.contact_name))),
	);
	const sorted = here ? [...found].sort((a, b) => kmBetween(here, a.location) - kmBetween(here, b.location)) : found;

	const open = (p?: Prospect) => navigation.navigate("ProspectForm", p ? { id: p.id } : undefined);

	const figure = (value: number, label: string, color: string) => (
		<Card style={styles.figure}>
			<Text style={[styles.value, { color }]}>{value}</Text>
			<Text style={[styles.caption, { color: colors.textSecondaryLight }]}>{label}</Text>
		</Card>
	);
	const figures = (
		<View style={styles.figures}>
			{figure(places.length - count("pending"), "Ya llegaste", colors.textPrimaryLight)}
			{figure(count("accepted"), "Aceptaron", STATUS.accepted.color)}
			{figure(count("pending"), "Te faltan", STATUS.pending.color)}
		</View>
	);

	const chips = (
		<ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsBox} contentContainerStyle={styles.chips}>
			<Chip label={`Todos ${places.length}`} active={!status} onPress={() => setStatus(null)} />
			{STATUSES.map((s) => (
				<Chip key={s} label={`${STATUS[s].label} ${count(s)}`} dot={STATUS[s].color} active={status === s} onPress={() => setStatus(status === s ? null : s)} />
			))}
		</ScrollView>
	);

	const used = new Set(places.map((p) => p.category_id));
	const filters = (
		<>
			<ListSearch value={query} onChange={setQuery} placeholder="Buscar lugar o persona" top />
			<View style={styles.pad}>
				<CustomDropdown
					placeholder="Todos los giros"
					options={(data?.categories ?? []).filter((c) => used.has(c.id)).map((c) => ({ value: c.id, label: c.label }))}
					value={category}
					onChange={setCategory}
					colors={colors}
				/>
			</View>
		</>
	);

	const list =
		sorted.length === 0 ? (
			<Empty
				icon="map-outline"
				title={places.length ? "Sin coincidencias" : "Aún no hay lugares"}
				text={places.length ? undefined : "Agrega el primero con el botón de abajo."}
			/>
		) : (
			<Card style={styles.flush}>
				{sorted.map((p, i) => (
					<Row
						key={p.id}
						last={i === sorted.length - 1}
						title={p.name}
						subtitle={[giro(p.category_id), p.contact_name].filter(Boolean).join(" · ")}
						leading={<View style={[styles.dot, { backgroundColor: STATUS[p.status].color }]} />}
						meta={<Text style={[styles.caption, { color: STATUS[p.status].color }]}>{STATUS[p.status].label}</Text>}
						right={here ? <Text style={[styles.caption, { color: colors.textSecondaryLight }]}>{distance(kmBetween(here, p.location))}</Text> : undefined}
						onPress={() => open(p)}
					/>
				))}
			</Card>
		);

	const map = <ProspectsMap places={found} total={places.length} here={here} names={wide} onPress={open} />;
	const add = <PrimaryButton title="Agregar lugar" leftIcon="add" onPress={() => open()} />;

	return (
		<StackScreen title="Prospectos" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : wide && hasMap ? (
				<View style={[styles.flex, { paddingBottom: bottom }]}>
					{chips}
					<View style={styles.split}>
						<View style={styles.side}>
							<View style={styles.pad}>{figures}</View>
							{filters}
							<Body refreshing={refreshing} onRefresh={refresh}>
								{list}
							</Body>
						</View>
						<View style={styles.mapSide}>
							{map}
							<View style={styles.addWide}>{add}</View>
						</View>
					</View>
				</View>
			) : (
				<View style={styles.flex}>
					<View style={styles.pad}>
						{figures}
						{hasMap && (
							<SegmentedChoice
								value={tab}
								options={[
									{ value: "map", label: "Mapa" },
									{ value: "list", label: "Lista" },
								]}
								onChange={setTab}
							/>
						)}
					</View>
					{view === "list" && filters}
					{chips}
					{view === "map" ? (
						<View style={[styles.flex, styles.pad]}>{map}</View>
					) : (
						<Body refreshing={refreshing} onRefresh={refresh}>
							{list}
						</Body>
					)}
					<View style={[styles.pad, styles.foot]}>{add}</View>
				</View>
			)}
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	pad: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
	foot: { paddingTop: Spacing.sm },
	figures: { flexDirection: "row", gap: Spacing.sm },
	figure: { flex: 1, alignItems: "center", paddingHorizontal: Spacing.xs, paddingVertical: Spacing.sm, gap: 0 },
	value: { fontSize: FontSize.xl, fontWeight: FontWeight.black },
	caption: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
	chipsBox: { flexGrow: 0 },
	chips: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
	split: { flex: 1, flexDirection: "row" },
	side: { width: 380 },
	mapSide: { flex: 1, paddingRight: Spacing.md, paddingBottom: Spacing.md, gap: Spacing.sm },
	addWide: { alignSelf: "flex-end", minWidth: 240 },
	flush: { paddingVertical: 0, gap: 0 },
	dot: { width: 12, height: 12, borderRadius: 6 },
});
