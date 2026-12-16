import React, { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	listCatalogs,
	saveCategory,
	saveGroup,
	saveVehicle,
	type Category,
	type CategoryGroup,
	type VehicleType,
} from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Badge, Body, Card, Empty, ErrorState, FilterTabs, Loading, Row, StackScreen } from "@/components/ui";
import { FormModal, type FormField, type FormValues } from "@/components/FormModal";
import { parseAmount } from "@/utils/format";
import { FULFILLMENT_MODES, SERVICE_PLACES } from "@/utils/labels";

type Tab = "categories" | "groups" | "vehicles";
type Editing =
	| { kind: "categories"; item: Category | null }
	| { kind: "groups"; item: CategoryGroup | null }
	| { kind: "vehicles"; item: VehicleType | null };

const ID_CATEGORY = /^[a-z][a-z0-9_]{1,40}$/;
type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** Íconos de transporte que ofrece Ionicons: el repartidor ve el elegido al registrar su vehículo. */
const VEHICLE_ICONS: IconName[] = [
	"bicycle-outline",
	"walk-outline",
	"speedometer-outline",
	"car-outline",
	"car-sport-outline",
	"bus-outline",
	"train-outline",
	"subway-outline",
	"boat-outline",
	"airplane-outline",
	"rocket-outline",
	"cube-outline",
	"cart-outline",
	"trail-sign-outline",
];

const ID_VEHICLE = /^[a-z][a-z0-9_]{1,30}$/;

export const CatalogsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [tab, setTab] = useState<Tab>("categories");
	const [editing, setEditing] = useState<Editing | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listCatalogs, []);

	const groupTitle = (id: string) => data?.groups.find((g) => g.id === id)?.title ?? id;

	// ---------- campos del formulario según lo que se edita
	const fields = (): FormField[] => {
		if (!editing || !data) return [];
		if (editing.kind === "groups") {
			const g = editing.item;
			return [
				{ key: "id", type: "text", label: "Clave", initial: g?.id ?? "", readOnly: !!g, required: true, minLength: 2, maxLength: 41, placeholder: "food_drink", hint: "Minúsculas, números y guion bajo. No se puede cambiar después." },
				{ key: "title", type: "text", label: "Título", initial: g?.title ?? "", required: true, minLength: 2, maxLength: 60 },
				{ key: "position", type: "number", label: "Orden", initial: String(g?.position ?? 0), decimals: 0, max: 999, hint: "Menor aparece primero." },
				{ key: "active", type: "switch", label: "Visible", initial: g?.active ?? true },
			];
		}
		if (editing.kind === "vehicles") {
			const v = editing.item;
			return [
				{ key: "id", type: "text", label: "Clave", initial: v?.id ?? "", readOnly: !!v, required: true, minLength: 2, maxLength: 31, placeholder: "tricycle", hint: "No se puede cambiar después." },
				{ key: "label", type: "text", label: "Nombre", initial: v?.label ?? "", required: true, minLength: 2, maxLength: 40 },
				{ key: "description", type: "text", label: "Descripción", initial: v?.description ?? "", maxLength: 120 },
				{ key: "icon", type: "icon", label: "Ícono", icons: v?.icon && !VEHICLE_ICONS.includes(v.icon as IconName) ? [v.icon as IconName, ...VEHICLE_ICONS] : VEHICLE_ICONS, initial: v?.icon ?? "car-outline" },
				{ key: "rank", type: "number", label: "Capacidad (rank)", initial: String(v?.rank ?? ""), required: true, decimals: 0, min: 1, max: 100, hint: "Un vehículo de rank mayor puede hacer lo que pide uno menor." },
				{ key: "requires_plate", type: "switch", label: "Exige placa", initial: v?.requires_plate ?? true },
				{ key: "allows_freight", type: "switch", label: "Sirve para fletes", initial: v?.allows_freight ?? false },
				{ key: "active", type: "switch", label: "Disponible", initial: v?.active ?? true },
			];
		}
		const c = editing.item;
		return [
			{ key: "id", type: "text", label: "Clave", initial: c?.id ?? "", readOnly: !!c, required: true, minLength: 2, maxLength: 41, placeholder: "optics", hint: "No se puede cambiar después." },
			{ key: "label", type: "text", label: "Nombre del giro", initial: c?.label ?? "", required: true, minLength: 2, maxLength: 80 },
			{ key: "group_id", type: "choice", label: "Grupo", options: data.groups.map((g) => ({ value: g.id, label: g.title })), initial: c?.group_id ?? data.groups[0]?.id ?? "", required: true },
			{ key: "position", type: "number", label: "Orden dentro del grupo", initial: String(c?.position ?? 0), decimals: 0, max: 999 },
			{ key: "modes", type: "multichoice", label: "Formas de atención sugeridas", options: FULFILLMENT_MODES, initial: c?.default_fulfillment_modes ?? ["delivery", "pickup"], required: true },
			{ key: "places", type: "multichoice", label: "Lugar del servicio sugerido", options: SERVICE_PLACES, initial: c?.default_service_places ?? ["at_business"], required: true },
			{ key: "active", type: "switch", label: "Visible al registrar negocios", initial: c?.active ?? true, hint: "Ocultarlo no afecta a los negocios que ya lo usan." },
		];
	};

	const fail = (message: string) =>
		run(async () => {
			throw new Error(message);
		});

	const submit = async (v: FormValues) => {
		if (!editing) return;
		const position = parseAmount(String(v.position ?? "0"));
		let action: () => Promise<void>;

		if (editing.kind === "groups") {
			const id = String(v.id).trim();
			if (!ID_CATEGORY.test(id)) return fail("La clave debe empezar con letra minúscula y usar solo minúsculas, números y guion bajo.");
			if (String(v.title).trim().length < 2) return fail("El título necesita al menos 2 caracteres.");
			action = () => saveGroup({ id, title: String(v.title).trim(), position: Math.round(position) || 0, active: !!v.active });
		} else if (editing.kind === "vehicles") {
			const id = String(v.id).trim();
			const rank = Math.round(parseAmount(String(v.rank)));
			if (!ID_VEHICLE.test(id)) return fail("La clave debe empezar con letra minúscula y usar solo minúsculas, números y guion bajo.");
			if (String(v.label).trim().length < 2) return fail("El nombre necesita al menos 2 caracteres.");
			if (!(rank > 0)) return fail("La capacidad (rank) debe ser un número mayor a 0.");
			action = () =>
				saveVehicle({
					id,
					label: String(v.label).trim(),
					description: String(v.description ?? "").trim(),
					icon: String(v.icon ?? "").trim() || "car-outline",
					rank,
					requires_plate: !!v.requires_plate,
					allows_freight: !!v.allows_freight,
					active: !!v.active,
				});
		} else {
			const id = String(v.id).trim();
			if (!ID_CATEGORY.test(id)) return fail("La clave debe empezar con letra minúscula y usar solo minúsculas, números y guion bajo.");
			if (String(v.label).trim().length < 2) return fail("El nombre necesita al menos 2 caracteres.");
			action = () =>
				saveCategory({
					id,
					label: String(v.label).trim(),
					group_id: String(v.group_id),
					position: Math.round(position) || 0,
					active: !!v.active,
					default_fulfillment_modes: v.modes as string[],
					default_service_places: v.places as string[],
				});
		}

		const ok = await run(action);
		if (ok) {
			setEditing(null);
			reload();
		}
	};

	const titleOf = () => {
		if (!editing) return "";
		const noun = editing.kind === "categories" ? "giro" : editing.kind === "groups" ? "grupo" : "vehículo";
		return editing.item ? `Editar ${noun}` : `Nuevo ${noun}`;
	};

	const status = (active: boolean) => <Badge label={active ? "Visible" : "Oculto"} tone={active ? "success" : "neutral"} />;

	return (
		<StackScreen
			title="Catálogos"
			onBack={navigation.goBack}
			right={
				<Pressable onPress={() => setEditing({ kind: tab, item: null } as Editing)} hitSlop={10} style={styles.add}>
					<Ionicons name="add-circle-outline" size={28} color={colors.textPrimaryLight} />
				</Pressable>
			}
		>
			<FilterTabs<Tab>
				value={tab}
				onChange={setTab}
				options={[
					{ value: "categories", label: "Giros" },
					{ value: "groups", label: "Grupos" },
					{ value: "vehicles", label: "Vehículos" },
				]}
			/>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Card style={styles.flush}>
						{tab === "categories" &&
							(data.categories.length === 0 ? (
								<Empty title="Sin giros" />
							) : (
								data.categories.map((c, i) => (
									<Row key={c.id} last={i === data.categories.length - 1} title={c.label} subtitle={`${groupTitle(c.group_id)} · ${c.id}`} meta={status(c.active)} onPress={() => setEditing({ kind: "categories", item: c })} />
								))
							))}
						{tab === "groups" &&
							(data.groups.length === 0 ? (
								<Empty title="Sin grupos" />
							) : (
								data.groups.map((g, i) => (
									<Row key={g.id} last={i === data.groups.length - 1} title={g.title} subtitle={`Orden ${g.position} · ${g.id}`} meta={status(g.active)} onPress={() => setEditing({ kind: "groups", item: g })} />
								))
							))}
						{tab === "vehicles" &&
							(data.vehicles.length === 0 ? (
								<Empty title="Sin vehículos" />
							) : (
								data.vehicles.map((v, i) => (
									<Row
										key={v.id}
										last={i === data.vehicles.length - 1}
										title={v.label}
										subtitle={`Capacidad ${v.rank}${v.allows_freight ? " · fletes" : ""}${v.requires_plate ? " · placa" : ""}`}
										leading={<Ionicons name={v.icon as React.ComponentProps<typeof Ionicons>["name"]} size={24} color={colors.textSecondaryLight} />}
										meta={status(v.active)}
										onPress={() => setEditing({ kind: "vehicles", item: v })}
									/>
								))
							))}
					</Card>
				</Body>
			)}

			<FormModal
				visible={!!editing}
				title={titleOf()}
				fields={fields()}
				loading={busy}
				onClose={() => setEditing(null)}
				onSubmit={submit}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	flush: { paddingVertical: 0, gap: 0 },
	add: { padding: 4 },
});
