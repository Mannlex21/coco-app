import React, { useState } from "react";
import { Image, Linking, Pressable, StyleSheet, View } from "react-native";
import { SearchInput } from "@coco/shared/components";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { fuzzyMatches } from "@coco/shared/utils/fuzzy";
import {
	getBusinessCatalog,
	moderate,
	type CatalogEntry,
	type ModerationAction,
	type ModerationKind,
} from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ActionBar, ActionButton, Badge, Body, Card, Empty, ErrorState, FilterTabs, InfoLine, Loading, StackScreen } from "@/components/ui";
import { FormModal } from "@/components/FormModal";
import { fmtDateTime, money } from "@/utils/format";
import { AUDIT_ACTIONS } from "@/utils/labels";

type Tab = "products" | "sections" | "groups" | "options" | "suggestions" | "business" | "history";

const KIND: Record<"products" | "sections" | "groups" | "options" | "suggestions", ModerationKind> = {
	products: "product",
	sections: "section",
	groups: "group",
	options: "option",
	suggestions: "suggestion",
};

/** Ocultar o eliminar una sección no bloquea sus productos. */
const SECTION_NOTE = " Sus productos aún se pueden pedir: para bloquear algo, oculta el producto.";

interface Pending {
	kind: ModerationKind;
	id: string | null;
	action: ModerationAction;
	title: string;
	message: string;
}

/** Todo lo que publicó un negocio, para ocultarlo, quitarle las fotos o eliminarlo. */
export const BusinessCatalogScreen = ({ navigation, route }: any) => {
	const id: string = route.params.id;
	const { colors } = useTheme();
	const { busy, run, confirm } = useRunAction();
	const { showDialog } = useDialog();
	const [tab, setTab] = useState<Tab>("products");
	const [search, setSearch] = useState<string>(route.params.search ?? "");
	const [pending, setPending] = useState<Pending | null>(null);
	const { data, loading, error, refreshing, refresh, reload } = useAdminData(() => getBusinessCatalog(id), [id]);

	const apply = async (p: Pending, reason: string) => {
		let message = "Se avisó al dueño.";
		const ok = await run(async () => {
			const result = await moderate({ business: id, kind: p.kind, id: p.id, action: p.action, reason });
			if (result.kept) message = "Ya tiene pedidos: queda oculto, sin fotos y fuera del menú. Se avisó al dueño.";
			if (result.filesLeft) message += " No se pudo borrar el archivo de la foto: bórralo desde Supabase.";
		});
		if (!ok) return;
		setPending(null);
		reload();
		showDialog({ title: "Listo", message, intent: "success" });
	};

	const open = (url: string) => Linking.openURL(url).catch(() => {});

	const photos = (urls: string[]) =>
		urls.length > 0 && (
			<View style={styles.photos}>
				{urls.map((url) => (
					<Pressable key={url} onPress={() => open(url)} accessibilityRole="imagebutton" accessibilityLabel="Ver foto">
						<Image source={{ uri: url }} style={[styles.photo, { backgroundColor: colors.inputBg }]} />
					</Pressable>
				))}
			</View>
		);

	const entry = (kind: ModerationKind, e: CatalogEntry) => (
		<Card key={e.id}>
			<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{e.name}</Text>
			{!!e.description && <Text style={{ color: colors.textSecondaryLight }}>{e.description}</Text>}
			{!!e.details && <Text style={{ color: colors.textSecondaryLight }}>{e.details}</Text>}
			{e.price != null && <Text style={{ color: colors.textSecondaryLight }}>{money(e.price)}</Text>}
			<View style={styles.badges}>
				{e.hidden ? <Badge label="Oculto por Coco" tone="error" /> : !e.available && <Badge label="Pausado" />}
				{!!e.banned && <Badge label={`Palabra: ${e.banned}`} tone="warning" />}
			</View>
			{photos(e.images ?? [])}
			<ActionBar>
				{e.hidden ? (
					<ActionButton
						label="Mostrar"
						icon="eye-outline"
						tone="success"
						disabled={busy}
						onPress={() =>
							confirm({
								title: "Volver a mostrar",
								message: `«${e.name}» vuelve como estaba antes de ocultarlo (activo o en pausa).`,
								action: () => moderate({ business: id, kind, id: e.id, action: "show" }),
								successMessage: "Se avisó al dueño.",
								onDone: reload,
							})
						}
					/>
				) : (
					<ActionButton
						label="Ocultar"
						icon="eye-off-outline"
						tone="warning"
						disabled={busy}
						onPress={() => setPending({ kind, id: e.id, action: "hide", title: "Ocultar", message: `«${e.name}» deja de verse y el negocio no podrá activarlo.${kind === "section" ? SECTION_NOTE : ""}` })}
					/>
				)}
				{!!e.images?.length && (
					<ActionButton
						label="Quitar fotos"
						icon="image-outline"
						disabled={busy}
						onPress={() => setPending({ kind, id: e.id, action: "remove_images", title: "Quitar fotos", message: `Se borran las fotos de «${e.name}», también de lo que use las mismas.` })}
					/>
				)}
				<ActionButton
					label="Eliminar"
					icon="trash-outline"
					tone="error"
					iconOnly
					disabled={busy}
					onPress={() => setPending({ kind, id: e.id, action: "remove", title: "Eliminar", message: `«${e.name}» se elimina. No se puede deshacer.${kind === "section" ? SECTION_NOTE : ""}` })}
				/>
			</ActionBar>
		</Card>
	);

	// shortcut: se pintan todos de una vez; pasar a FlatList si un negocio llega a cientos de productos.
	const list = tab === "business" || tab === "history" ? null : tab;
	const term = search.trim();
	const shown = data && list ? data[list].filter((e) => !term || fuzzyMatches(term, e.name, e.description, e.details)) : [];

	const removeFromBusiness = (action: ModerationAction, title: string, message: string) =>
		setPending({ kind: "business", id: null, action, title, message });

	return (
		<StackScreen title="Catálogo" onBack={navigation.goBack}>
			<FilterTabs<Tab>
				value={tab}
				onChange={setTab}
				options={[
					{ value: "products", label: "Productos", count: data?.products.length },
					{ value: "sections", label: "Secciones", count: data?.sections.length },
					{ value: "groups", label: "Grupos", count: data?.groups.length },
					{ value: "options", label: "Extras", count: data?.options.length },
					{ value: "suggestions", label: "Sugeridos", count: data?.suggestions.length },
					{ value: "business", label: "Negocio" },
					{ value: "history", label: "Historial" },
				]}
			/>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body refreshing={refreshing} onRefresh={refresh}>
					{list && (
						<>
							<SearchInput value={search} onChangeText={setSearch} onClear={() => setSearch("")} colors={colors} placeholder="Buscar" />
							{shown.length === 0 ? <Empty title="Nada por aquí" /> : shown.map((e) => entry(KIND[list], e))}
						</>
					)}
					{tab === "business" && (
						<Card>
							<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{data.business.name}</Text>
							{!!data.business.banned && <Badge label={`Palabra: ${data.business.banned}`} tone="warning" />}
							<Text style={{ color: colors.textSecondaryLight }}>{data.business.description || "Sin descripción"}</Text>
							{photos([data.business.logo_url, data.business.cover_url].filter((u): u is string => !!u))}
							<ActionBar>
								{!!data.business.logo_url && (
									<ActionButton label="Quitar logo" icon="image-outline" disabled={busy} onPress={() => removeFromBusiness("remove_logo", "Quitar logo", "Se borra el logo.")} />
								)}
								{!!data.business.cover_url && (
									<ActionButton label="Quitar portada" icon="image-outline" disabled={busy} onPress={() => removeFromBusiness("remove_cover", "Quitar portada", "Se borra la portada.")} />
								)}
							</ActionBar>
							{!!data.business.description && (
								<ActionBar>
									<ActionButton label="Quitar descripción" icon="text-outline" disabled={busy} onPress={() => removeFromBusiness("remove_description", "Quitar descripción", "Se borra la descripción.")} />
								</ActionBar>
							)}
						</Card>
					)}
					{tab === "history" &&
						(data.history.length === 0 ? (
							<Empty title="Sin advertencias ni medidas" />
						) : (
							data.history.map((h) => (
								<Card key={h.created_at}>
									<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{AUDIT_ACTIONS[h.action] ?? h.action}</Text>
									{!!h.detail.name && <InfoLine label="Elemento" value={h.detail.name} />}
									{!!(h.detail.reason || h.detail.message) && <Text style={{ color: colors.textPrimaryLight }}>{h.detail.reason || h.detail.message}</Text>}
									<InfoLine label="Fecha" value={fmtDateTime(h.created_at)} />
								</Card>
							))
						))}
				</Body>
			)}

			<FormModal
				visible={!!pending}
				title={pending?.title ?? ""}
				message={pending?.message}
				confirmText={pending?.title}
				loading={busy}
				fields={[{ key: "reason", type: "multiline", label: "Motivo (lo lee el dueño)", required: true, minLength: 5, maxLength: 300 }]}
				onClose={() => setPending(null)}
				onSubmit={(v) => pending && apply(pending, String(v.reason).trim())}
			/>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	badges: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
	photos: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
	photo: { width: 72, height: 72, borderRadius: BorderRadius.md },
});
