import { parseAmount } from "@coco/shared/utils/numberInput";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { AddZonesSheet } from "@coco/shared/components/AddZonesSheet";
import { FloatingSaveButton, InputField, PrimaryButton, ScreenHeader, useSaveButtonClearance } from "@coco/shared/components";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { splitZoneKey, zoneLabel } from "@coco/shared/utils/address";
import { useBusiness } from "@coco/shared/hooks/supabase";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import type { Business } from "@coco/shared/core/entities";
import { formatMoney } from "@/screens/Orders/orderUi";

/** Costo de envío válido (0 a 1,000, mismo límite que la base) o null. */
const parseCost = (text: string) => {
	const n = parseAmount(text);
	return text.trim() !== "" && Number.isFinite(n) && n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null;
};
const COST_ERROR = "Escribe un monto entre $0 y $1,000.";

type Row = { key: string; cost: number | null };

/**
 * Alcance del negocio: zonas donde atiende. Una zona es un municipio (su ciudad con todas sus colonias, clave
 * "Estado|Municipio") o una localidad lejos de la ciudad (clave "Estado|Municipio|Localidad", ej. Coamiles, en Tuxpan),
 * que se agrega aparte. Solo los clientes con su dirección predeterminada en una de ellas ven el negocio y le pueden
 * pedir. Su propia zona va siempre y no se quita (la base la agrega y la protege).
 * Con repartidor propio, cada zona tiene su costo de envío: la propia es el `deliveryCost` del negocio y las demás
 * `business_coverage.delivery_cost`; sin costo, la base no acepta pedidos a domicilio a esa zona.
 */
export const BusinessCoverageScreen = ({ navigation, route }: any) => {
	const business: Business = route.params.business;
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const supabase = useSupabaseContext();
	const { updateBusiness } = useBusiness();
	const { showDialog } = useDialog();
	const keys = useFormKeys();
	const notice = useNotice();
	const [ownKey, setOwnKey] = useState<string | null>(null);
	const [ownMode, setOwnMode] = useState(false);
	const [ownCost, setOwnCost] = useState(0);
	const [rows, setRows] = useState<Row[]>([]);
	const [loading, setLoading] = useState(true);
	const [adding, setAdding] = useState(false);
	const tablet = useIsTablet();
	const saveClearance = useSaveButtonClearance();
	const [newCost, setNewCost] = useState("");
	const [newCostError, setNewCostError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [editing, setEditing] = useState<string | null>(null);
	const [editValue, setEditValue] = useState("");
	const [editError, setEditError] = useState<string | null>(null);

	const load = useCallback(async () => {
		const [biz, coverage] = await Promise.all([
			supabase.from("businesses").select('municipality_key, own_delivery_pricing, "deliveryCost"').eq("id", business.id).maybeSingle(),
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
			setOwnMode(biz.data?.own_delivery_pricing ?? false);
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

	/** Agrega las zonas elegidas en la hoja; true si salió bien (la hoja se cierra). */
	const add = async (picked: string[]): Promise<true | string> => {
		if (picked.length === 0) return "Elige al menos una zona";
		// Las que ya atiende se omiten: elegir «Todas» no obliga a quitar antes las que ya tiene.
		const fresh = picked.filter((key) => !rows.some((r) => r.key === key));
		if (fresh.length === 0) return "Esas zonas ya están en tu lista";
		const cost = ownMode ? parseCost(newCost) : null;
		if (ownMode && cost === null) return setNewCostError(COST_ERROR), COST_ERROR;
		setSaving(true);
		const { error } = await supabase
			.from("business_coverage")
			.insert(fresh.map((key) => ({ business_id: business.id, municipality_key: key, delivery_cost: cost })));
		setSaving(false);
		if (error) return error.message;
		setNewCost("");
		setRows((r) => [...r, ...fresh.map((key) => ({ key, cost }))]);
		return true;
	};

	const remove = (key: string) =>
		showDialog({
			title: "Dejar de atender",
			message: `Los clientes de ${zoneLabel(key)} ya no verán tu negocio ni podrán pedirte. ¿Continuar?`,
			type: "options",
			intent: "error",
			confirmText: "Quitar",
			onConfirm: async () => {
				const { error } = await supabase
					.from("business_coverage")
					.delete()
					.eq("business_id", business.id)
					.eq("municipality_key", key);
				if (error) return notice.show("error", error.message);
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
			notice.show("error", e?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
		} finally {
			setSaving(false);
		}
	};

	const addZones = (
		<AddZonesSheet
			visible={adding}
			onClose={() => setAdding(false)}
			onAdd={add}
			saving={saving}
			farFrom={{ key: ownKey, who: "business" }}
			existing={[...(ownKey ? [ownKey] : []), ...rows.map((r) => r.key)]}
			// La primera vez vienen el estado y municipio del negocio; una vez que ya agregó zonas, los selectores arrancan vacíos.
			initial={rows.every((r) => r.key === ownKey) && ownKey ? [ownKey] : []}
			renderExtra={(picked) =>
				ownMode ? (
					<InputField money
						label={picked.length > 1 ? "Costo de envío a esas zonas (MXN)" : "Costo de envío a esa zona (MXN)"}
						showLabel
						placeholder="0.00"
						maxLength={7}
						value={newCost}
						error={newCostError}
						onChangeText={(v) => {
							setNewCost(v);
							setNewCostError(null);
						}}
					/>
				) : null
			}
		/>
	);
	if (tablet && adding) return addZones;

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Zonas que atiendes" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{loading ? (
				<ActivityIndicator style={{ marginTop: Spacing.xl }} color={colors.businessBg} />
			) : (
				<FormScrollView
					contentContainerStyle={[styles.content, { paddingBottom: saveClearance }]}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}
				>
					<Text style={{ color: colors.textSecondaryLight }}>
						Solo los clientes de estas zonas ven tu negocio y te pueden pedir (a domicilio cuenta la zona de la
						dirección de entrega). Elegir un municipio cubre su ciudad y colonias; las localidades lejos de la ciudad
						se agregan por separado. Tu propia zona siempre está incluida.
					</Text>
					{ownMode && (
						<Text style={{ color: colors.textSecondaryLight }}>
							Con tus repartidores, cada zona tiene su costo de envío. Una zona sin costo no recibe pedidos a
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
						const { state: st, municipality: mun, zone } = splitZoneKey(key);
						const name = zone || mun;
						const own = key === ownKey;
						const cost = own ? ownCost : rowCost;
						return (
							<View key={key} style={[styles.row, { borderColor: colors.borderLight }]}>
								<View style={styles.rowTop}>
									<Ionicons name="location-outline" size={20} color={colors.businessBg} />
									<View style={{ flex: 1 }}>
										<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{name}</Text>
										<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
											{zone ? `Fuera de la ciudad · ${mun}, ${st}` : `Ciudad y colonias · ${st}`}
											{own ? " · Tu zona" : ""}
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
											accessibilityLabel={`Cambiar costo de envío a ${name}`}
										>
											<Ionicons name="create-outline" size={20} color={colors.textSecondaryLight} />
										</TouchableOpacity>
									)}
									{!own && (
										<TouchableOpacity onPress={() => remove(key)} hitSlop={10} accessibilityLabel={`Quitar ${name}`}>
											<Ionicons name="trash-outline" size={20} color={colors.textSecondaryLight} />
										</TouchableOpacity>
									)}
								</View>
								{editing === key && (
									<View style={{ gap: Spacing.sm }}>
										<InputField money
											label={`Costo de envío a ${name} (MXN)`}
											showLabel
											placeholder="0.00"
											maxLength={7}
											value={editValue}
											error={editError}
											onChangeText={(v) => {
												setEditValue(v);
												setEditError(null);
											}}
											{...keys.last(0, saveEdit, saving)}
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
				</FormScrollView>
			)}
			{!loading && <FloatingSaveButton notice={notice} title="Agregar zonas" onPress={() => setAdding(true)} />}
			{addZones}
		</SoftKeyboardAvoidingView>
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
});
