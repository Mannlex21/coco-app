import React, { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import {
	listBannedWords,
	listCatalogs,
	setBannedWord,
	saveCancelReason,
	saveCategory,
	saveErrandType,
	saveGroup,
	saveVehicle,
	type CancelReason,
	type Category,
	type ErrandTypeRow,
	type CategoryGroup,
	type VehicleType,
} from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Badge, Body, Card, Empty, ErrorState, FilterTabs, ListSearch, Loading, matches, Row, StackScreen } from "@/components/ui";
import { FormModal, type FormField, type FormValues } from "@/components/FormModal";
import { parseAmount } from "@/utils/format";
import { FULFILLMENT_MODES, SERVICE_PLACES } from "@/utils/labels";

type Tab = "categories" | "groups" | "vehicles" | "errands" | "reasons" | "words";
type Editing =
	| { kind: "categories"; item: Category | null }
	| { kind: "groups"; item: CategoryGroup | null }
	| { kind: "vehicles"; item: VehicleType | null }
	| { kind: "errands"; item: ErrandTypeRow | null }
	| { kind: "reasons"; item: CancelReason | null }
	| { kind: "words"; item: null };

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

const ERRAND_ICONS: IconName[] = [
	"bag-handle-outline",
	"paper-plane-outline",
	"hourglass-outline",
	"document-text-outline",
	"repeat-outline",
	"git-branch-outline",
	"help-circle-outline",
	"car-outline",
	"cart-outline",
	"gift-outline",
	"key-outline",
	"medkit-outline",
	"paw-outline",
	"cube-outline",
];

const ROUTES = [
	{ value: "to_me", label: "De un lugar al cliente" },
	{ value: "from_me", label: "Del cliente a un lugar" },
	{ value: "round_trip", label: "Ida y vuelta" },
	{ value: "multi", label: "Varias paradas" },
];

const RULES = [
	{ value: "overdue", label: "Solo vencido el tiempo máximo" },
	{ value: "no_activity", label: "Repartidor sin avances" },
	{ value: "mutual", label: "El repartidor confirma" },
	{ value: "review", label: "Lo revisa soporte" },
];

export const CatalogsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const [tab, setTab] = useState<Tab>("categories");
	const [query, setQuery] = useState("");
	const [editing, setEditing] = useState<Editing | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(listCatalogs, []);
	const { data: words, reload: reloadWords } = useAdminData(listBannedWords, []);
	const { confirm } = useRunAction();

	const groupTitle = (id: string) => data?.groups.find((g) => g.id === id)?.title ?? id;

	const categories = (data?.categories ?? []).filter((c) => matches(query, c.label, c.id, groupTitle(c.group_id)));
	const groups = (data?.groups ?? []).filter((g) => matches(query, g.title, g.id));
	const vehicles = (data?.vehicles ?? []).filter((v) => matches(query, v.label, v.id));
	const errands = (data?.errands ?? []).filter((t) => matches(query, t.label, t.id));
	const reasons = (data?.reasons ?? []).filter((r) => matches(query, r.label, r.code));
	const banned = (words ?? []).filter((w) => matches(query, w));
	const total = { categories: data?.categories, groups: data?.groups, vehicles: data?.vehicles, errands: data?.errands, reasons: data?.reasons, words }[tab]?.length ?? 0;

	// ---------- campos del formulario según lo que se edita
	const fields = (): FormField[] => {
		if (!editing || !data) return [];
		if (editing.kind === "words") {
			return [
				{ key: "word", type: "text", label: "Palabra o frase", required: true, minLength: 3, maxLength: 40, hint: "Se busca completa (y en plural), sin importar acentos ni mayúsculas." },
			];
		}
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
		if (editing.kind === "errands") {
			const t = editing.item;
			const icon = (t?.icon ?? "bag-handle-outline") as IconName;
			return [
				{ key: "id", type: "text", label: "Clave", initial: t?.id ?? "", readOnly: !!t, required: true, minLength: 2, maxLength: 31, placeholder: "pharmacy", hint: "No se puede cambiar después." },
				{ key: "label", type: "text", label: "Nombre", initial: t?.label ?? "", required: true, minLength: 2, maxLength: 40 },
				{ key: "description", type: "text", label: "Descripción", initial: t?.description ?? "", maxLength: 160 },
				{ key: "icon", type: "icon", label: "Ícono", icons: ERRAND_ICONS.includes(icon) ? ERRAND_ICONS : [icon, ...ERRAND_ICONS], initial: icon },
				{ key: "route", type: "choice", label: "Recorrido", options: ROUTES, initial: t?.route ?? "to_me", required: true },
				{ key: "max_stops", type: "number", label: "Máximo de lugares", initial: String(t?.max_stops ?? 4), decimals: 0, min: 1, max: 6, visibleIf: (v) => v.route === "multi" },
				{ key: "extra_stop_fee", type: "number", label: "Cargo por lugar extra", initial: String(t?.extra_stop_fee ?? 0), decimals: 2, max: 10000, visibleIf: (v) => v.route === "multi" },
				{ key: "min_fee", type: "number", label: "Tarifa mínima", initial: String(t?.min_fee ?? ""), required: true, decimals: 2, max: 10000 },
				{ key: "max_minutes", type: "number", label: "Tiempo máximo (minutos)", initial: String(t?.max_minutes ?? 120), required: true, decimals: 0, min: 15, max: 1440, hint: "Pasado ese tiempo el cliente puede cancelar." },
				{ key: "allows_wait", type: "switch", label: "Permite espera cobrada", initial: t?.allows_wait ?? false },
				{ key: "position", type: "number", label: "Orden", initial: String(t?.position ?? 0), decimals: 0, max: 999 },
				{ key: "active", type: "switch", label: "Disponible", initial: t?.active ?? true },
			];
		}
		if (editing.kind === "reasons") {
			const r = editing.item;
			return [
				{ key: "code", type: "text", label: "Clave", initial: r?.code ?? "", readOnly: !!r, required: true, minLength: 2, maxLength: 31, placeholder: "wrong_place", hint: "No se puede cambiar después." },
				{ key: "label", type: "text", label: "Motivo que ve el cliente", initial: r?.label ?? "", required: true, minLength: 3, maxLength: 80 },
				{ key: "rule", type: "choice", label: "Cuándo cancela", options: RULES, initial: r?.rule ?? "review", required: true },
				{ key: "position", type: "number", label: "Orden", initial: String(r?.position ?? 0), decimals: 0, max: 999 },
				{ key: "active", type: "switch", label: "Visible", initial: r?.active ?? true },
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

		if (editing.kind === "words") {
			action = () => setBannedWord(String(v.word), true);
		} else if (editing.kind === "groups") {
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
		} else if (editing.kind === "errands") {
			const id = String(v.id).trim();
			const minFee = parseAmount(String(v.min_fee));
			if (!ID_VEHICLE.test(id)) return fail("La clave debe empezar con letra minúscula y usar solo minúsculas, números y guion bajo.");
			if (String(v.label).trim().length < 2) return fail("El nombre necesita al menos 2 caracteres.");
			if (!(minFee >= 0)) return fail("Escribe la tarifa mínima.");
			action = () =>
				saveErrandType({
					id,
					label: String(v.label).trim(),
					description: String(v.description ?? "").trim(),
					icon: String(v.icon),
					route: String(v.route),
					allows_wait: !!v.allows_wait,
					max_stops: Math.round(parseAmount(String(v.max_stops || "1"))) || 1,
					min_fee: minFee,
					extra_stop_fee: parseAmount(String(v.extra_stop_fee || "0")) || 0,
					max_minutes: Math.round(parseAmount(String(v.max_minutes))),
					position: Math.round(position) || 0,
					active: !!v.active,
				});
		} else if (editing.kind === "reasons") {
			const code = String(v.code).trim();
			if (!ID_VEHICLE.test(code)) return fail("La clave debe empezar con letra minúscula y usar solo minúsculas, números y guion bajo.");
			if (String(v.label).trim().length < 3) return fail("El motivo necesita al menos 3 caracteres.");
			action = () =>
				saveCancelReason({ code, label: String(v.label).trim(), rule: String(v.rule), position: Math.round(position) || 0, active: !!v.active });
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
			reloadWords();
		}
	};

	const titleOf = () => {
		if (!editing) return "";
		if (editing.kind === "words") return "Nueva palabra prohibida";
		const noun = { categories: "giro", groups: "grupo", vehicles: "vehículo", errands: "tipo de mandado", reasons: "motivo" }[editing.kind];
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
				onChange={(next) => {
					setTab(next);
					setQuery("");
				}}
				options={[
					{ value: "categories", label: "Giros" },
					{ value: "groups", label: "Grupos" },
					{ value: "vehicles", label: "Vehículos" },
					{ value: "errands", label: "Mandados" },
					{ value: "reasons", label: "Motivos" },
					{ value: "words", label: "Prohibidas" },
				]}
			/>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<>
				<ListSearch value={query} onChange={setQuery} placeholder="Buscar en esta pestaña" count={total} />
				<Body refreshing={refreshing} onRefresh={refresh}>
					<Card style={styles.flush}>
						{!!query.trim() &&
							({ categories, groups, vehicles, errands, reasons, words: banned }[tab].length === 0) && (
								<Empty icon="search-outline" title="Sin coincidencias" />
							)}
						{tab === "categories" &&
							(data.categories.length === 0 ? (
								<Empty title="Sin giros" />
							) : (
								categories.map((c, i) => (
									<Row key={c.id} last={i === categories.length - 1} title={c.label} subtitle={`${groupTitle(c.group_id)} · ${c.id}`} meta={status(c.active)} onPress={() => setEditing({ kind: "categories", item: c })} />
								))
							))}
						{tab === "groups" &&
							(data.groups.length === 0 ? (
								<Empty title="Sin grupos" />
							) : (
								groups.map((g, i) => (
									<Row key={g.id} last={i === groups.length - 1} title={g.title} subtitle={`Orden ${g.position} · ${g.id}`} meta={status(g.active)} onPress={() => setEditing({ kind: "groups", item: g })} />
								))
							))}
						{tab === "vehicles" &&
							(data.vehicles.length === 0 ? (
								<Empty title="Sin vehículos" />
							) : (
								vehicles.map((v, i) => (
									<Row
										key={v.id}
										last={i === vehicles.length - 1}
										title={v.label}
										subtitle={`Capacidad ${v.rank}${v.allows_freight ? " · fletes" : ""}${v.requires_plate ? " · placa" : ""}`}
										leading={<Ionicons name={v.icon as React.ComponentProps<typeof Ionicons>["name"]} size={24} color={colors.textSecondaryLight} />}
										meta={status(v.active)}
										onPress={() => setEditing({ kind: "vehicles", item: v })}
									/>
								))
							))}
						{tab === "errands" &&
							errands.map((t, i) => (
								<Row
									key={t.id}
									last={i === errands.length - 1}
									title={t.label}
									subtitle={`Desde $${t.min_fee} · ${t.max_minutes} min`}
									leading={<Ionicons name={t.icon as IconName} size={24} color={colors.textSecondaryLight} />}
									meta={status(t.active)}
									onPress={() => setEditing({ kind: "errands", item: t })}
								/>
							))}
						{tab === "words" &&
							banned.map((w, i) => (
								<Row
									key={w}
									last={i === banned.length - 1}
									title={w}
									meta={<Badge label="Quitar" tone="neutral" />}
									onPress={() =>
										confirm({
											title: "Quitar palabra",
											message: `Los negocios podrán volver a usar «${w}».`,
											confirmText: "Quitar",
											intent: "warning",
											action: () => setBannedWord(w, false),
											onDone: reloadWords,
										})
									}
								/>
							))}
						{tab === "reasons" &&
							reasons.map((r, i) => (
								<Row
									key={r.code}
									last={i === reasons.length - 1}
									title={r.label}
									subtitle={RULES.find((x) => x.value === r.rule)?.label}
									meta={status(r.active)}
									onPress={() => setEditing({ kind: "reasons", item: r })}
								/>
							))}
					</Card>
				</Body>
				</>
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
