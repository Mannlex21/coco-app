import React, { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { PrimaryButton } from "@coco/shared/components";
import { AddZonesSheet } from "@coco/shared/components/AddZonesSheet";
import { InputField } from "@coco/shared/components/InputField";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { listZoneWarnings, setZoneWarning, type ZoneWarning } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Body, Card, Empty, ErrorState, ListSearch, Loading, matches, Row, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { zoneLabel } from "@/utils/format";

/** Distancia del aviso de zona lejana según la zona desde la que se mide; sin valor propio se usa la general. */
export const ZoneWarningsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const { showDialog } = useDialog();
	const [editing, setEditing] = useState<ZoneWarning | null>(null);
	const general = usePlatformSettings("zone_")?.zone_warn_km;
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listZoneWarnings, []);
	const tablet = useIsTablet();
	const insets = useSafeAreaInsets();
	const [adding, setAdding] = useState(false);
	const [query, setQuery] = useState("");
	const [newKm, setNewKm] = useState("");
	const [saving, setSaving] = useState(false);
	// Las que ya tienen distancia propia se editan en la lista, no se agregan otra vez.
	const own = (data ?? []).filter((z) => z.warn_km != null).map((z) => z.zone_key);

	const remove = (key: string) =>
		showDialog({
			title: "Quitar distancia",
			message: `${zoneLabel(key)} volverá a usar la distancia general${general == null ? "" : ` (${distance(general)})`}. Si no tiene negocios ni repartidores, sale de la lista.`,
			type: "options",
			intent: "error",
			confirmText: "Quitar",
			onConfirm: async () => {
				if (await run(() => setZoneWarning(key, null))) reload();
			},
		});

	const openAdd = () => {
		setNewKm("");
		setAdding(true);
	};

	const add = async (keys: string[]) => {
		const km = Number(newKm);
		if (newKm === "" || km > 500) return "Escribe la distancia, de 0 a 500 kilómetros";
		setSaving(true);
		try {
			await Promise.all(keys.filter((k) => !own.includes(k)).map((k) => setZoneWarning(k, km)));
			return true;
		} catch (e: any) {
			return e?.message ?? "No se pudo guardar. Inténtalo de nuevo.";
		} finally {
			setSaving(false);
			reload();
		}
	};

	const addSheet = (
		<AddZonesSheet
			visible={adding}
			onClose={() => setAdding(false)}
			onAdd={add}
			saving={saving}
			existing={own}
			renderExtra={() => (
				<InputField
					label="Kilómetros para avisar"
					placeholder="Ej. 25"
					value={newKm}
					onChangeText={(t) => setNewKm(t.replace(/\D/g, ""))}
					keyboardType="number-pad"
					maxLength={3}
					flush
				/>
			)}
		/>
	);
	// En tablet y web agregar es una página en el lugar de la lista.
	if (tablet && adding) return addSheet;

	const found = (data ?? []).filter((z) => matches(query, zoneLabel(z.zone_key)));
	const distance = (km: number) => (km === 0 ? "Sin aviso" : `${km} km`);
	const summary = (z: ZoneWarning) => {
		if (z.warn_km != null) return distance(z.warn_km);
		return general == null ? "General" : `${distance(general)} (general)`;
	};

	return (
		<StackScreen title="Aviso de zona lejana" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<>
				<ListSearch value={query} onChange={setQuery} placeholder="Buscar zona" count={data.length} />
				<Body refreshing={refreshing} onRefresh={refresh} bottomSpace={96}>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Al agregar una zona más lejos que esta distancia, se avisa al negocio o repartidor de lo que cuesta cancelar.
						Se mide desde la zona del negocio o de la dirección del repartidor. La distancia general está en Ajustes de la
						plataforma.
					</Text>
					{data.length === 0 ? (
						<Empty icon="map-outline" title="Aún no hay zonas" text="Agrega una, o aparecerán cuando haya negocios o repartidores registrados." />
					) : found.length === 0 ? (
						<Empty icon="search-outline" title="Sin coincidencias" />
					) : (
						<Card style={styles.flush}>
							{found.map((z, i) => (
								<Row
									key={z.zone_key}
									last={i === found.length - 1}
									title={zoneLabel(z.zone_key)}
									onPress={() => setEditing(z)}
									right={
										<View style={styles.right}>
											<Text style={[styles.value, { color: z.warn_km == null ? colors.textSecondaryLight : colors.textPrimaryLight }]}>
												{summary(z)}
											</Text>
											{/* El hueco se reserva en todas para que las distancias queden alineadas. */}
											<View style={styles.trash}>
												{z.warn_km != null && (
													<TouchableOpacity
														onPress={() => remove(z.zone_key)}
														hitSlop={10}
														accessibilityRole="button"
														accessibilityLabel={`Quitar distancia de ${zoneLabel(z.zone_key)}`}
													>
														<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
													</TouchableOpacity>
												)}
											</View>
										</View>
									}
								/>
							))}
						</Card>
					)}
				</Body>
				</>
			)}

			{!!data && !loading && (
				<View pointerEvents="box-none" style={[styles.floating, { bottom: insets.bottom + Spacing.md }]}>
					<PrimaryButton title="Agregar zona" leftIcon="add" onPress={openAdd} style={styles.floatingButton} />
				</View>
			)}
			{!tablet && addSheet}

			<FormModal
				visible={!!editing}
				title="Distancia de aviso"
				message={editing ? zoneLabel(editing.zone_key) : undefined}
				confirmText="Guardar"
				loading={busy}
				fields={[
					{
						key: "km",
						type: "number",
						decimals: 0,
						max: 500,
						label: "Kilómetros",
						initial: editing?.warn_km != null ? String(editing.warn_km) : "",
						hint: "Vacío: usa la distancia general. 0: sin aviso en esta zona.",
					},
				]}
				onClose={() => setEditing(null)}
				onSubmit={async (v) => {
					if (!editing) return;
					const km = v.km === "" ? null : Number(v.km);
					if (await run(() => setZoneWarning(editing.zone_key, km))) {
						setEditing(null);
						reload();
					}
				}}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	floating: { position: "absolute", left: Spacing.md, right: Spacing.md, alignItems: "center" },
	floatingButton: { width: "100%", maxWidth: 420 },
	flush: { paddingVertical: 0, gap: 0 },
	value: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	right: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	trash: { width: 24, alignItems: "center" },
});
