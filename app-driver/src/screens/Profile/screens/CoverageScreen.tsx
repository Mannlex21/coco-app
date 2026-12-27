import { useNotice } from "@coco/shared/components/StickyFooter";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { AddZonesSheet } from "@coco/shared/components/AddZonesSheet";
import { FloatingSaveButton, ScreenHeader, useSaveButtonClearance } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { selectScopeKey, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { splitZoneKey, zoneLabel } from "@coco/shared/utils/address";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Alcance del repartidor (tabla driver_coverage): zonas donde acepta trabajar. Una zona es un municipio (su ciudad con
 * todas sus colonias) o una localidad lejos de la ciudad (ej. Coamiles, en Tuxpan), que se agrega aparte porque no
 * todos quieren ir tan lejos. Como independiente solo le llegan pedidos y mandados que recogen Y entregan dentro de
 * esta lista (lo filtra la base). Los pedidos de los negocios donde es repartidor propio no dependen de ella.
 */
export const CoverageScreen = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const notice = useNotice();
	const userId = useAppStore((s) => s.user?.id);
	const homeKey = useAddressStore(selectScopeKey);
	const [keys, setKeys] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [adding, setAdding] = useState(false);
	const tablet = useIsTablet();
	const saveClearance = useSaveButtonClearance();
	const [saving, setSaving] = useState(false);

	const load = useCallback(async () => {
		if (!userId) return;
		const { data, error } = await supabase
			.from("driver_coverage")
			.select("municipality_key")
			.eq("driver_id", userId)
			.order("created_at");
		if (error) {
			showDialog({ title: "No se pudo cargar", message: "Revisa tu conexión e inténtalo de nuevo.", intent: "error" });
		} else {
			setKeys((data ?? []).map((c) => c.municipality_key));
		}
		setLoading(false);
	}, [supabase, userId, showDialog]);

	useEffect(() => {
		load();
	}, [load]);

	/** Agrega las zonas elegidas en la hoja; true si salió bien (la hoja se cierra). */
	const add = async (picked: string[]): Promise<true | string> => {
		if (picked.length === 0 || !userId) return "Elige al menos una zona";
		// Las que ya tiene se omiten: elegir «Todas» no obliga a quitar antes las que ya tiene.
		const fresh = picked.filter((key) => !keys.includes(key));
		if (fresh.length === 0) return "Esas zonas ya están en tu lista";
		setSaving(true);
		const { error } = await supabase
			.from("driver_coverage")
			.insert(fresh.map((key) => ({ driver_id: userId, municipality_key: key })));
		setSaving(false);
		if (error) return error.message;
		setKeys((k) => [...k, ...fresh]);
		return true;
	};

	const remove = (key: string) =>
		showDialog({
			title: "Dejar de trabajar aquí",
			message:
				keys.length === 1
					? `Es tu única zona: sin ninguna no recibirás ofertas como independiente. ¿Quitar ${zoneLabel(key)}?`
					: `Ya no recibirás pedidos que recojan o entreguen en ${zoneLabel(key)}. ¿Continuar?`,
			type: "options",
			intent: "error",
			confirmText: "Quitar",
			onConfirm: async () => {
				const { error } = await supabase
					.from("driver_coverage")
					.delete()
					.eq("driver_id", userId!)
					.eq("municipality_key", key);
				if (error) return notice.show("error", error.message);
				setKeys((k) => k.filter((x) => x !== key));
			},
		});

	const addZones = (
		<AddZonesSheet
			visible={adding}
			onClose={() => setAdding(false)}
			onAdd={add}
			saving={saving}
			farFrom={{ key: homeKey, who: "driver" }}
			existing={keys}
			// La primera vez viene la zona de su dirección; una vez que ya agregó zonas, los selectores arrancan vacíos.
			initial={keys.length === 0 && homeKey ? [homeKey] : []}
		/>
	);
	if (tablet && adding) return addZones;

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Zonas donde trabajas" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{loading ? (
				<ActivityIndicator style={{ marginTop: Spacing.xl }} color={colors.driverBg} />
			) : (
				<ScrollView
					contentContainerStyle={[styles.content, { paddingBottom: saveClearance }]}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}
				>
					<Text style={{ color: colors.textSecondaryLight }}>
						Como independiente solo recibes pedidos y mandados que se recogen y se entregan en estas zonas. Elegir un
						municipio cubre su ciudad y colonias; las localidades lejos de la ciudad se agregan por separado.
						Los pedidos de los negocios donde eres repartidor propio te llegan igual.
					</Text>
					{keys.length === 0 && (
						<Text style={{ color: colors.error }}>
							No tienes zonas: no recibirás ofertas como independiente. Agrega al menos una.
						</Text>
					)}
					{keys.map((key) => {
						const { state: st, municipality: mun, zone } = splitZoneKey(key);
						const name = zone || mun;
						return (
							<View key={key} style={[styles.row, { borderColor: colors.borderLight }]}>
								<Ionicons name="location-outline" size={20} color={colors.driverBg} />
								<View style={{ flex: 1 }}>
									<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{name}</Text>
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
										{zone ? `Fuera de la ciudad · ${mun}, ${st}` : `Ciudad y colonias · ${st}`}
										{key === homeKey ? " · Tu dirección" : ""}
									</Text>
								</View>
								<TouchableOpacity onPress={() => remove(key)} hitSlop={10} accessibilityLabel={`Quitar ${name}`}>
									<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
								</TouchableOpacity>
							</View>
						);
					})}

				</ScrollView>
			)}
			{!loading && <FloatingSaveButton notice={notice} title="Agregar zonas" onPress={() => setAdding(true)} />}
			{addZones}
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
});
