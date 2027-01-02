import React, { useEffect, useState } from "react";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import * as Location from "expo-location";
import { currentPosition } from "@coco/shared/utils/location";
import { PrimaryButton, SecondaryButton } from "@coco/shared/components";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { Chip } from "@coco/shared/components/Chip";
import { CustomDropdown } from "@coco/shared/components/CustomDropdown";
import { FieldError } from "@coco/shared/components/FieldError";
import { FieldLabel, FormSection } from "@coco/shared/components/FormHeadings";
import { InputField } from "@coco/shared/components/InputField";
import { PinField } from "@coco/shared/components/LocationPinPicker";
import { MonthCalendar } from "@coco/shared/components/MonthCalendar";
import { SelectField } from "@coco/shared/components/SelectField";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, Spacing } from "@coco/shared/config/theme";
import type { GeoLocation } from "@coco/shared/core/entities";
import { emptyAddress } from "@coco/shared/utils/address";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useToast } from "@coco/shared/providers";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { MAPBOX_TOKEN } from "@coco/shared/utils/geocoding";
import { googleMapsUrl, isValidGeo, whatsappUrl } from "@coco/shared/utils/maps";
import { deleteProspect, listProspects, saveProspect, type Prospect, type ProspectStatus } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { ErrorState, Loading, StackScreen } from "@/components/ui";
import { isoDay } from "@/utils/format";
import { STATUS, STATUSES } from "./prospects";


const NO_ADDRESS = emptyAddress();

const day = (iso: string) => new Date(`${iso}T12:00:00`);

/** Alta y edición de un lugar visitado (§7.5: avisa con un toast y sale al guardar). */
export const ProspectFormScreen = ({ navigation, route }: any) => {
	const id: string | undefined = route.params?.id;
	const { data, loading, error, reload } = useAdminData(listProspects, []);
	const place = data?.places.find((p) => p.id === id);

	return (
		<StackScreen title={id ? "Editar lugar" : "Nuevo lugar"} onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : !data || (id && !place) ? (
				<ErrorState message={error ?? "Ese lugar ya no existe."} onRetry={reload} />
			) : (
				<Form place={place} categories={data.categories} done={navigation.goBack} />
			)}
		</StackScreen>
	);
};

const Form = ({ place, categories, done }: { place?: Prospect; categories: { id: string; label: string; active: boolean }[]; done: () => void }) => {
	const { colors } = useTheme();
	const { showToast } = useToast();
	const { showDialog } = useDialog();
	const { busy, confirm } = useRunAction();
	const { notice, scrollRef, field, check } = useFormErrors();
	const [saving, setSaving] = useState(false);
	const [name, setName] = useState(place?.name ?? "");
	const [category, setCategory] = useState<string | null>(place?.category_id ?? null);
	const [status, setStatus] = useState<ProspectStatus>(place?.status ?? "visited");
	const [location, setLocation] = useState<GeoLocation | null>(place?.location ?? null);
	const [contact, setContact] = useState(place?.contact_name ?? "");
	const [phone, setPhone] = useState(place?.phone ?? "");
	const [returnOn, setReturnOn] = useState(place?.return_on ?? null);
	const [note, setNote] = useState(place?.note ?? "");
	const [picking, setPicking] = useState(false);
	const [locating, setLocating] = useState(false);

	const locate = async () => {
		setLocating(true);
		try {
			const { granted } = await Location.requestForegroundPermissionsAsync();
			if (!granted) return;
			const { coords } = await currentPosition(Location.Accuracy.High);
			setLocation({ lat: coords.latitude, lng: coords.longitude });
		} catch {
			// Sin GPS se marca a mano en el mapa.
		} finally {
			setLocating(false);
		}
	};

	// Un lugar nuevo sale en donde está parada la persona.
	useEffect(() => {
		if (!place) void locate();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const { errorOf, validate } = check({
		name: name.trim().length < 2 && "Escribe el nombre del lugar.",
		category: !category && "Elige el giro.",
		location: !isValidGeo(location) && "Marca dónde está.",
		phone: !!phone && phone.length !== 10 && "El teléfono lleva 10 dígitos.",
	});

	const save = async () => {
		if (!validate() || !category || !location) return;
		setSaving(true);
		try {
			await saveProspect(place?.id, {
				name: name.trim(),
				category_id: category,
				location,
				status,
				contact_name: contact.trim() || null,
				phone: phone || null,
				return_on: returnOn,
				note: note.trim() || null,
			});
			showToast("Lugar guardado");
			done();
		} catch (e) {
			showDialog({ title: "No se pudo guardar", message: friendlyMessage(e instanceof Error ? e.message : ""), intent: "error" });
		} finally {
			setSaving(false);
		}
	};

	const remove = () =>
		confirm({
			title: "Eliminar lugar",
			message: `Se borra «${place!.name}» de tus visitas.`,
			confirmText: "Eliminar",
			intent: "error",
			action: () => deleteProspect(place!.id),
			onDone: done,
		});

	return (
		<>
			<ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
				{place && (
					<View style={styles.actions}>
						<SecondaryButton title="Cómo llegar" style={styles.half} onPress={() => void Linking.openURL(googleMapsUrl({ location: place.location }))} />
						{!!place.phone && (
							<SecondaryButton title="WhatsApp" style={styles.half} onPress={() => void Linking.openURL(whatsappUrl(place.phone!))} />
						)}
					</View>
				)}

				<View ref={field("name")}>
					<InputField flush label="Nombre del lugar" value={name} onChangeText={setName} maxLength={80} error={errorOf("name")} placeholder={category ? `Ej. ${examplesFor(category).business}` : "Nombre del negocio"} />
				</View>
				<View ref={field("category")} style={styles.field}>
					<FieldLabel>Giro</FieldLabel>
					<CustomDropdown
						placeholder="Elige el giro"
						options={categories.filter((c) => c.active || c.id === category).map((c) => ({ value: c.id, label: c.label }))}
						value={category}
						onChange={setCategory}
						colors={colors}
						clearable={false}
					/>
					<FieldError message={errorOf("category")} />
				</View>
				<View style={styles.field}>
					<FieldLabel>¿Cómo te fue?</FieldLabel>
					<View style={styles.chips}>
						{STATUSES.map((s) => (
							<Chip key={s} label={STATUS[s].label} dot={STATUS[s].color} active={status === s} onPress={() => setStatus(s)} />
						))}
					</View>
				</View>
				<View ref={field("location")} style={styles.field}>
					<FieldLabel>Ubicación</FieldLabel>
					{MAPBOX_TOKEN && (
						// El pin trae el margen de los campos; aquí van al ras.
						<View style={styles.pin}>
							<PinField value={location} parts={NO_ADDRESS} onChange={setLocation} height={180} hint="Mueve el mapa hasta poner el pin sobre el lugar." />
						</View>
					)}
					<SecondaryButton title={locating ? "Buscando…" : "Usar donde estoy"} disabled={locating} onPress={() => void locate()} />
					<FieldError message={errorOf("location")} />
				</View>

				<FormSection title="Opcional">
					<InputField flush label="Persona con quien hablaste" value={contact} onChangeText={setContact} maxLength={80} />
					<View ref={field("phone")}>
						<InputField flush label="Teléfono o WhatsApp" value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, ""))} keyboardType="phone-pad" maxLength={10} error={errorOf("phone")} />
					</View>
					<SelectField
						label="Volver el"
						placeholder="Sin fecha"
						value={returnOn ? day(returnOn).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" }) : null}
						onPress={() => setPicking(true)}
					/>
					<InputField flush label="Nota" value={note} onChangeText={setNote} maxLength={500} multiline lines={3} />
				</FormSection>

				{place?.visited_at && (
					<Text style={{ color: colors.textSecondaryLight }}>
						Primera visita: {new Date(place.visited_at).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })}
					</Text>
				)}
				{place && <SecondaryButton title="Eliminar lugar" disabled={busy} onPress={remove} />}
			</ScrollView>

			<StickyFooter notice={notice} bar>
				<PrimaryButton title="Guardar" loading={saving} onPress={() => void save()} />
			</StickyFooter>

			<AnimatedModal visible={picking} onRequestClose={() => setPicking(false)} variant="center">
				<View style={[styles.calendar, { backgroundColor: colors.surfaceLight }]}>
					<MonthCalendar
						selected={returnOn ? day(returnOn) : null}
						minDate={new Date()}
						onSelect={(date) => {
							setReturnOn(isoDay(date));
							setPicking(false);
						}}
					/>
					<SecondaryButton
						title="Sin fecha"
						onPress={() => {
							setReturnOn(null);
							setPicking(false);
						}}
					/>
				</View>
			</AnimatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md, width: "100%", maxWidth: 720, alignSelf: "center" },
	actions: { flexDirection: "row", gap: Spacing.sm },
	half: { flex: 1 },
	field: { gap: Spacing.xs },
	pin: { marginHorizontal: -5 },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	calendar: { width: "100%", maxWidth: 420, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: Spacing.sm },
});
