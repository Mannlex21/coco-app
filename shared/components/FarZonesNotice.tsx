import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { splitZoneKey } from "@coco/shared/utils/address";
import { kmBetween } from "@coco/shared/utils/maps";

export interface FarFrom {
	/** Zona desde la que se mide: la del negocio o la de la dirección del repartidor. Sin ella no hay aviso. */
	key: string | null;
	who: "business" | "driver";
}

const municipalityOf = (key: string) => key.split("|").slice(0, 2).join("|");

/**
 * Aviso al agregar zonas lejanas: no bloquea, explica qué cuesta cancelar. La distancia es la de la zona de origen
 * (mx_zones.zone_warn_km) o, si no tiene, la general (platform_settings.zone_warn_km).
 */
export const FarZonesNotice = ({ from, picked }: { from: FarFrom; picked: string[] }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const general = usePlatformSettings("zone_")?.zone_warn_km;
	const free = usePlatformSettings("free_cancels")?.free_cancels_month;
	const [centers, setCenters] = useState<Record<string, { lat: number; lng: number; warnKm: number | null }>>({});
	// Se piden por municipio: la consulta no crece al elegir «Todas».
	const municipalities = [...new Set([...(from.key ? [from.key] : []), ...picked].map(municipalityOf))].sort().join("\n");

	useEffect(() => {
		// Sin el ajuste general la base aún no tiene las distancias: no se consulta.
		if (general === undefined || !municipalities) return;
		let cancelled = false;
		supabase
			.from("mx_zones")
			.select("key, center_lat, center_lng, zone_warn_km")
			.in("municipality_key", municipalities.split("\n"))
			.then(({ data, error }) => {
				if (cancelled) return;
				if (error) return console.error("Error cargando zonas:", error);
				setCenters((prev) => {
					const next = { ...prev };
					for (const z of data ?? []) {
						if (z.center_lat != null && z.center_lng != null) next[z.key!] = { lat: z.center_lat, lng: z.center_lng, warnKm: z.zone_warn_km };
					}
					return next;
				});
			});
		return () => {
			cancelled = true;
		};
	}, [supabase, general, municipalities]);

	const origin = from.key ? centers[from.key] : undefined;
	const limit = origin?.warnKm ?? general;
	if (!limit || !origin) return null;
	const far = picked
		.flatMap((key) => (centers[key] ? [{ key, km: kmBetween(origin, centers[key]) }] : []))
		.filter((z) => z.km > limit)
		.sort((a, b) => b.km - a.km);
	if (far.length === 0) return null;

	const business = from.who === "business";
	const many = far.length > 1;
	const where = `${many ? "Estas zonas están" : "Esta zona está"} a más de ${limit} km ${business ? "de tu negocio" : "de tu dirección"}.`;
	const cost = business
		? `Si cancelas pedidos ya aceptados más de ${free} veces al mes, cada una extra se puede cobrar.`
		: `Si sueltas más de ${free} mandados al mes, cada uno extra se puede cobrar.`;

	return (
		<View accessibilityRole="alert" style={[styles.box, { backgroundColor: colors.warningLight }]}>
			<Ionicons name="warning-outline" size={20} color={colors.warning} />
			<View style={styles.body}>
				<Text style={[styles.text, { color: colors.textPrimaryLight }]}>
					{where} Agrégala{many ? "s" : ""} solo si de verdad puedes dar servicio ahí.
					{free != null ? ` ${cost}` : ""}
				</Text>
				<View style={[styles.list, { borderTopColor: colors.warning }]}>
					{far.map(({ key, km }) => {
						const { zone, municipality } = splitZoneKey(key);
						return (
							<View key={key} style={styles.row}>
								<Text style={[styles.text, { color: colors.textPrimaryLight }]}>•</Text>
								<Text style={[styles.text, styles.name, { color: colors.textPrimaryLight }]}>{zone || municipality}</Text>
								<Text style={[styles.text, styles.km, { color: colors.textPrimaryLight }]}>{Math.round(km)} km</Text>
							</View>
						);
					})}
				</View>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	box: { flexDirection: "row", gap: Spacing.sm, padding: Spacing.md, borderRadius: BorderRadius.md },
	body: { flex: 1, gap: Spacing.xs },
	text: { fontSize: FontSize.sm },
	list: { marginTop: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.xs },
	row: { flexDirection: "row", gap: Spacing.sm },
	name: { flex: 1 },
	km: { fontWeight: FontWeight.bold },
});
