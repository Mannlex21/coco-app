import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { MunicipalityPicker, splitMunicipalityKey as label } from "@coco/shared/components/MunicipalityPicker";
import { PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { selectScopeKey, useAddressStore } from "@coco/shared/hooks/useAddresses";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/**
 * Alcance del repartidor (tabla driver_coverage): municipios donde acepta trabajar. Como independiente solo le
 * llegan pedidos y mandados que recogen Y entregan dentro de esta lista (lo filtra la base). Los pedidos de los
 * negocios donde es repartidor propio no dependen de ella.
 */
export const CoverageScreen = () => {
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const userId = useAppStore((s) => s.user?.id);
	const homeKey = useAddressStore(selectScopeKey);
	const [keys, setKeys] = useState<string[]>([]);
	const [loading, setLoading] = useState(true);
	const [picked, setPicked] = useState<string | null>(null);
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
			const list = (data ?? []).map((c) => c.municipality_key);
			setKeys(list);
			// Sin ninguno: se sugiere el de su dirección predeterminada.
			if (list.length === 0) setPicked(homeKey);
		}
		setLoading(false);
	}, [supabase, userId, homeKey, showDialog]);

	useEffect(() => {
		load();
	}, [load]);

	const add = async () => {
		if (!picked || !userId) return;
		if (keys.includes(picked)) {
			return showDialog({ title: "Ya está en tu lista", message: `${label(picked).municipality} ya está en tu lista.`, intent: "info" });
		}
		setSaving(true);
		const { error } = await supabase.from("driver_coverage").insert({ driver_id: userId, municipality_key: picked });
		setSaving(false);
		if (error) return showDialog({ title: "No se pudo agregar", message: error.message, intent: "error" });
		setKeys((k) => [...k, picked]);
		setPicked(null);
	};

	const remove = (key: string) =>
		showDialog({
			title: "Dejar de trabajar aquí",
			message:
				keys.length === 1
					? `Es tu único municipio: sin ninguno no recibirás ofertas como independiente. ¿Quitar ${label(key).municipality}?`
					: `Ya no recibirás pedidos que recojan o entreguen en ${label(key).municipality}. ¿Continuar?`,
			type: "options",
			intent: "error",
			confirmText: "Quitar",
			onConfirm: async () => {
				const { error } = await supabase
					.from("driver_coverage")
					.delete()
					.eq("driver_id", userId!)
					.eq("municipality_key", key);
				if (error) return showDialog({ title: "No se pudo quitar", message: error.message, intent: "error" });
				setKeys((k) => k.filter((x) => x !== key));
			},
		});

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Municipios donde trabajas" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{loading ? (
				<ActivityIndicator style={{ marginTop: Spacing.xl }} color={colors.driverBg} />
			) : (
				<ScrollView
					contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.md) + Spacing.lg }]}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}
				>
					<Text style={{ color: colors.textSecondaryLight }}>
						Como independiente solo recibes pedidos y mandados que se recogen y se entregan en estos municipios.
						Los pedidos de los negocios donde eres repartidor propio te llegan igual.
					</Text>
					{keys.length === 0 && (
						<Text style={{ color: colors.error }}>
							No tienes municipios: no recibirás ofertas como independiente. Agrega al menos uno.
						</Text>
					)}
					{keys.map((key) => {
						const { state: st, municipality: mun } = label(key);
						return (
							<View key={key} style={[styles.row, { borderColor: colors.borderLight }]}>
								<Ionicons name="location-outline" size={20} color={colors.driverBg} />
								<View style={{ flex: 1 }}>
									<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{mun}</Text>
									<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
										{st}
										{key === homeKey ? " · Tu dirección" : ""}
									</Text>
								</View>
								<TouchableOpacity onPress={() => remove(key)} hitSlop={10} accessibilityLabel={`Quitar ${mun}`}>
									<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
								</TouchableOpacity>
							</View>
						);
					})}

					<Text style={[styles.subtitle, { color: colors.textPrimaryLight }]}>Agregar municipio</Text>
					<MunicipalityPicker value={picked} onChange={setPicked} />
					<PrimaryButton title="Agregar" loading={saving} disabled={!picked} onPress={add} />
				</ScrollView>
			)}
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
	subtitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, marginTop: Spacing.md },
});
