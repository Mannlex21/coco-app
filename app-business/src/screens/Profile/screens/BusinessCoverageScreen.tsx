import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { MunicipalityPicker, splitMunicipalityKey as label } from "@coco/shared/components/MunicipalityPicker";
import { InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import type { Business, DeliveryMode } from "@coco/shared/core/entities";
import { formatMoney } from "@/screens/Orders/orderUi";

/** Costo de envío válido (0 a 1,000, mismo límite que la base) o null. */
const parseCost = (text: string) => {
	const n = Number(text.replace(",", ".").trim());
	return text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null;
};
const COST_ERROR = "Escribe un monto entre $0 y $1,000.";

type Row = { key: string; cost: number | null };

/**
 * Alcance del negocio: municipios donde atiende (clave "Estado|Municipio"). Solo los clientes con su dirección
 * predeterminada en uno de ellos ven el negocio y le pueden pedir. Su propio municipio va siempre y no se quita
 * (la base lo agrega y lo protege).
 * Con repartidor propio, cada municipio tiene su costo de envío: el propio es el `deliveryCost` del negocio y los
 * demás `business_coverage.delivery_cost`; sin costo, la base no acepta pedidos a domicilio a ese municipio.
 */
export const BusinessCoverageScreen = ({ navigation, route }: any) => {
	const business: Business = route.params.business;
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const { updateBusiness } = useBusiness();
	const { showDialog } = useDialog();
	const [ownKey, setOwnKey] = useState<string | null>(null);
	const [mode, setMode] = useState<DeliveryMode | null>(null);
	const [ownCost, setOwnCost] = useState(0);
	const [rows, setRows] = useState<Row[]>([]);
	const [loading, setLoading] = useState(true);
	const [picked, setPicked] = useState<string | null>(null);
	const [newCost, setNewCost] = useState("");
	const [newCostError, setNewCostError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [editing, setEditing] = useState<string | null>(null);
	const [editValue, setEditValue] = useState("");
	const [editError, setEditError] = useState<string | null>(null);
	const ownMode = mode === "own";

	const load = useCallback(async () => {
		const [biz, coverage] = await Promise.all([
			supabase.from("businesses").select('municipality_key, delivery_mode, "deliveryCost"').eq("id", business.id).maybeSingle(),
			supabase
				.from("business_coverage")
				.select("municipality_key, delivery_cost")
				.eq("business_id", business.id)
				.order("created_at"),
		]);
		if (biz.error || coverage.error) {
			showDialog({ title: "No se pudo cargar", message: "Revisa tu conexión e inténtalo de nuevo.", intent: "error" });
		} else {
			setOwnKey(biz.data?.municipality_key ?? null);
			setMode((biz.data?.delivery_mode as DeliveryMode) ?? null);
			setOwnCost(Number(biz.data?.deliveryCost ?? 0));
			setRows(
				(coverage.data ?? []).map((c) => ({
					key: c.municipality_key,
					cost: c.delivery_cost === null ? null : Number(c.delivery_cost),
				})),
			);
		}
		setLoading(false);
	}, [supabase, business.id, showDialog]);

	useEffect(() => {
		load();
	}, [load]);

	const add = async () => {
		if (!picked) return;
		const key = picked;
		if (rows.some((r) => r.key === key)) {
			return showDialog({ title: "Ya lo atiendes", message: `${label(key).municipality} ya está en tu lista.`, intent: "info" });
		}
		const cost = ownMode ? parseCost(newCost) : null;
		if (ownMode && cost === null) return setNewCostError(COST_ERROR);
		setSaving(true);
		const { error } = await supabase
			.from("business_coverage")
			.insert({ business_id: business.id, municipality_key: key, delivery_cost: cost });
		setSaving(false);
		if (error) return showDialog({ title: "No se pudo agregar", message: error.message, intent: "error" });
		setPicked(null);
		setNewCost("");
		setRows((r) => [...r, { key, cost }]);
	};

	const remove = (key: string) =>
		showDialog({
			title: "Dejar de atender",
			message: `Los clientes de ${label(key).municipality} ya no verán tu negocio ni podrán pedirte. ¿Continuar?`,
			type: "options",
			intent: "error",
			confirmText: "Quitar",
			onConfirm: async () => {
				const { error } = await supabase
					.from("business_coverage")
					.delete()
					.eq("business_id", business.id)
					.eq("municipality_key", key);
				if (error) return showDialog({ title: "No se pudo quitar", message: error.message, intent: "error" });
				setRows((r) => r.filter((x) => x.key !== key));
			},
		});

	const startEdit = (key: string, cost: number | null) => {
		setEditing(key);
		setEditValue(cost === null ? "" : String(cost));
		setEditError(null);
	};

	const saveEdit = async () => {
		if (!editing) return;
		const cost = parseCost(editValue);
		if (cost === null) return setEditError(COST_ERROR);
		setSaving(true);
		try {
			if (editing === ownKey) {
				// El de su propio municipio es el costo de envío del negocio.
				await updateBusiness(business.id, { deliveryCost: cost });
				setOwnCost(cost);
			} else {
				const { error } = await supabase
					.from("business_coverage")
					.update({ delivery_cost: cost })
					.eq("business_id", business.id)
					.eq("municipality_key", editing);
				if (error) throw error;
				setRows((r) => r.map((x) => (x.key === editing ? { ...x, cost } : x)));
			}
			setEditing(null);
		} catch (e: any) {
			showDialog({ title: "No se pudo guardar", message: e?.message ?? "Inténtalo de nuevo.", intent: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Municipios que atiendes" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{loading ? (
				<ActivityIndicator style={{ marginTop: Spacing.xl }} color={colors.businessBg} />
			) : (
				<KeyboardAwareScrollView
					contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, Spacing.md) + Spacing.lg }]}
					keyboardShouldPersistTaps="handled"
					enableOnAndroid
					showsVerticalScrollIndicator={false}
				>
					<Text style={{ color: colors.textSecondaryLight }}>
						Solo los clientes de estos municipios ven tu negocio y te pueden pedir (a domicilio cuenta el municipio
						de la dirección de entrega). Tu propio municipio siempre está incluido.
					</Text>
					{ownMode && (
						<Text style={{ color: colors.textSecondaryLight }}>
							Con tus repartidores, cada municipio tiene su costo de envío. Un municipio sin costo no recibe pedidos a
							domicilio (sí para recoger en tienda).
						</Text>
					)}
					{!ownKey && (
						<Text style={{ color: colors.error }}>
							Tu negocio aún no tiene dirección con estado y municipio: los clientes no lo ven. Complétala en
							Información del negocio.
						</Text>
					)}
					{rows.map(({ key, cost: rowCost }) => {
						const { state: st, municipality: mun } = label(key);
						const own = key === ownKey;
						const cost = own ? ownCost : rowCost;
						return (
							<View key={key} style={[styles.row, { borderColor: colors.borderLight }]}>
								<View style={styles.rowTop}>
									<Ionicons name="location-outline" size={20} color={colors.businessBg} />
									<View style={{ flex: 1 }}>
										<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{mun}</Text>
										<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
											{st}
											{own ? " · Tu municipio" : ""}
										</Text>
										{ownMode && (
											<Text
												style={{
													color: cost === null ? colors.error : colors.textPrimaryLight,
													fontSize: FontSize.sm,
												}}
											>
												{cost === null ? "Sin costo de envío: no recibe pedidos a domicilio" : `Envío ${formatMoney(cost)}`}
											</Text>
										)}
									</View>
									{ownMode && editing !== key && (
										<TouchableOpacity
											onPress={() => startEdit(key, cost)}
											hitSlop={10}
											accessibilityLabel={`Cambiar costo de envío a ${mun}`}
										>
											<Ionicons name="create-outline" size={20} color={colors.textSecondaryLight} />
										</TouchableOpacity>
									)}
									{!own && (
										<TouchableOpacity onPress={() => remove(key)} hitSlop={10} accessibilityLabel={`Quitar ${mun}`}>
											<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
										</TouchableOpacity>
									)}
								</View>
								{editing === key && (
									<View style={{ gap: Spacing.sm }}>
										<InputField
											label={`Costo de envío a ${mun} (MXN)`}
											showLabel
											placeholder="0.00"
											keyboardType="numeric"
											maxLength={7}
											value={editValue}
											error={editError}
											onChangeText={(v) => {
												setEditValue(v);
												setEditError(null);
											}}
										/>
										<View style={styles.editActions}>
											<TouchableOpacity onPress={() => setEditing(null)} style={styles.cancel}>
												<Text style={{ color: colors.textSecondaryLight }}>Cancelar</Text>
											</TouchableOpacity>
											<View style={{ flex: 1 }}>
												<PrimaryButton title="Guardar" loading={saving} onPress={saveEdit} />
											</View>
										</View>
									</View>
								)}
							</View>
						);
					})}

					<Text style={[styles.subtitle, { color: colors.textPrimaryLight }]}>Agregar municipio</Text>
					<MunicipalityPicker value={picked} onChange={setPicked} />
					{ownMode && (
						<InputField
							label="Costo de envío a ese municipio (MXN)"
							showLabel
							placeholder="0.00"
							keyboardType="numeric"
							maxLength={7}
							value={newCost}
							error={newCostError}
							onChangeText={(v) => {
								setNewCost(v);
								setNewCostError(null);
							}}
						/>
					)}
					<PrimaryButton title="Agregar" loading={saving} disabled={!picked} onPress={add} />
				</KeyboardAwareScrollView>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	row: {
		gap: Spacing.sm,
		padding: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	rowTop: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	editActions: { flexDirection: "row", alignItems: "center", gap: Spacing.md },
	cancel: { paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm },
	subtitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold, marginTop: Spacing.md },
});
