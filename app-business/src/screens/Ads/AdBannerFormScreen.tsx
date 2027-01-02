import { useMemo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { AdBanner } from "@coco/shared/components/AdBanner";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { InputField } from "@coco/shared/components/InputField";
import { MonthCalendar } from "@coco/shared/components/MonthCalendar";
import { NumberStepper } from "@coco/shared/components/NumberStepper";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { SelectField } from "@coco/shared/components/SelectField";
import { SingleSelectField } from "@coco/shared/components/SingleSelectField";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { BorderRadius, FontSize, Spacing } from "@coco/shared/config/theme";
import { AD_CTAS, useAdQuery, type AdCta } from "@coco/shared/hooks/supabase/useAds";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { examplesFor } from "@coco/shared/utils/categoryExamples";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useIsWide } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { coverCrop } from "@coco/shared/infrastructure/supabase/imageRules";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { useToast } from "@coco/shared/providers/ToastContext";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { Card, Line, Note, Waiting } from "./AdParts";
import { longDay, money } from "./format";

interface Quote {
	price: number;
	balance: number;
	zones: number;
	weeks: { monday: string; free: boolean }[];
}

const MAX_WEEKS = 8;
const toDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromDay = (day: string) => new Date(`${day}T00:00:00`);

/** Crear un banner: se envía a revisión y el costo se aparta del saldo para anuncios. */
export const AdBannerFormScreen = ({ navigation }: any) => {
	const supabase = useSupabaseContext();
	const storage = useMemo(() => new StorageRepository(supabase), [supabase]);
	const { colors } = useTheme();
	const { showToast } = useToast();
	const wide = useIsWide();
	const validation = useFormErrors();
	const business = useAppStore((s) => s.activeBusiness);
	const quote = useAdQuery<Quote>("ad_banner_quote", business ? { p_business: business.id } : null);

	const [image, setImage] = useState<string | null>(null);
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [cta, setCta] = useState<AdCta>("order");
	const [chosenStart, setStart] = useState<string | null>(null);
	const [offerUntil, setOfferUntil] = useState<string | null>(null);
	const [chosenWeeks, setWeeks] = useState(1);
	const [calendar, setCalendar] = useState(false);
	const [sending, setSending] = useState(false);
	const [errors, setErrors] = useState<Partial<Record<"image" | "title" | "offer", string>>>({});

	const data = quote.data;
	const free = data?.weeks.filter((w) => w.free) ?? [];
	const start = chosenStart && free.some((w) => w.monday === chosenStart) ? chosenStart : (free[0]?.monday ?? null);
	// Semanas seguidas con lugar desde la elegida y que la oferta todavía cubra.
	let maxWeeks = 0;
	for (let i = data?.weeks.findIndex((w) => w.monday === start) ?? -1; i >= 0 && maxWeeks < MAX_WEEKS; i++) {
		const week = data?.weeks[i];
		if (!week?.free || (offerUntil && week.monday > offerUntil)) break;
		maxWeeks++;
	}
	const weeks = Math.min(chosenWeeks, Math.max(1, maxWeeks));
	const total = (data?.price ?? 0) * weeks;
	const short = !!data && data.balance < total;

	const pick = async () => {
		const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
		if (status !== "granted") return validation.notice.show("error", "Necesitamos permiso para acceder a tus fotos.");
		// En iOS el recorte del selector solo es cuadrado: ahí se recorta al centro, sin preguntar.
		const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: Platform.OS === "android", aspect: [40, 17] });
		if (result.canceled) return;
		let uri: string;
		try {
			const original = await ImageManipulator.manipulate(result.assets[0].uri).renderAsync();
			const banner = await ImageManipulator.manipulate(original)
				.crop(coverCrop(original.width, original.height, 960 / 408))
				.resize({ width: 960, height: 408 })
				.renderAsync();
			uri = (await banner.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri;
		} catch {
			return setErrors((e) => ({ ...e, image: "No se pudo leer la imagen. Prueba con otra." }));
		}
		const problem = await storage.checkImage(uri);
		if (problem) return setErrors((e) => ({ ...e, image: problem }));
		setImage(uri);
		setErrors((e) => ({ ...e, image: undefined }));
	};

	const send = async () => {
		if (!business || !start) return;
		const found: typeof errors = {};
		if (!image) found.image = "Sube la imagen del anuncio";
		if (!title.trim()) found.title = "Escribe el título";
		if (!offerUntil || offerUntil < start) found.offer = "Elige hasta cuándo vale tu oferta";
		setErrors(found);
		if (!validation.report(found)) return;
		setSending(true);
		const upload = await storage.uploadImage(image!, "merchants", business.id, ["ads"]);
		if (!upload.url) {
			setSending(false);
			return validation.notice.show("error", upload.error ?? "No se pudo subir la imagen.");
		}
		const { error } = await supabase.rpc("ad_banner_submit", {
			p_business: business.id,
			p_title: title,
			p_body: body,
			p_cta: cta,
			p_image_url: upload.url,
			p_starts_on: start,
			p_weeks: weeks,
			p_offer_until: offerUntil!,
		});
		setSending(false);
		if (error) {
			quote.reload();
			return validation.notice.show("error", friendlyMessage(error.message, "No se pudo enviar. Inténtalo de nuevo."));
		}
		showToast("Anuncio enviado a revisión");
		navigation.goBack();
	};

	const preview = (
		<View style={styles.column}>
			<Note>Así se verá</Note>
			<AdBanner imageUrl={image} title={title} body={body} cta={cta} />
			<Card>
				<Line label="Por semana" value={money(data?.price ?? 0)} />
				<Line label="Total" value={money(total)} />
				<Line label="Tu saldo" value={money(data?.balance ?? 0)} />
				<Note>Se aparta de tu saldo al enviarlo y regresa si se rechaza.</Note>
				{short && (
					<>
						<Note warning>No te alcanza el saldo.</Note>
						<SecondaryButton title="Comprar saldo" onPress={() => navigation.navigate("AdSaldo")} />
					</>
				)}
			</Card>
		</View>
	);

	const fields = (
		<View style={styles.column}>
			<View ref={validation.field("image")} collapsable={false} style={styles.gap}>
				<Note>Usa cualquier foto: se recorta a lo ancho, como se ve en la vista previa. Sin códigos QR, ligas ni botones pintados.</Note>
				<SecondaryButton title={image ? "Cambiar imagen" : "Subir imagen"} onPress={pick} disabled={sending} />
				{!!errors.image && <Note warning>{errors.image}</Note>}
			</View>
			<View ref={validation.field("title")} collapsable={false}>
				<InputField label={`Título · ${title.length} de 45`} showLabel placeholder={examplesFor(useAppStore.getState().activeBusiness?.category).ad} value={title} maxLength={45} error={errors.title} editable={!sending} onChangeText={setTitle} />
			</View>
			<InputField label={`Texto · ${body.length} de 35`} showLabel placeholder="Solo este mes" value={body} maxLength={35} editable={!sending} onChangeText={setBody} />
			<SegmentedChoice label="Botón" value={cta} options={[...AD_CTAS]} onChange={setCta} disabled={sending} />
			{start ? (
				<SingleSelectField label="Empieza" options={free.map((w) => ({ value: w.monday, label: longDay(w.monday) }))} value={start} onChange={setStart} disabled={sending} />
			) : (
				<Note warning>No hay lugar en las próximas semanas.</Note>
			)}
			{!!start && start !== data?.weeks[0]?.monday && <Note warning>Antes de esa fecha no hay lugar.</Note>}
			<View ref={validation.field("offer")} collapsable={false}>
				<SelectField label="La oferta vence" value={offerUntil ? longDay(offerUntil) : null} placeholder="Elige la fecha" error={errors.offer ?? null} disabled={sending} onPress={() => setCalendar(true)} />
			</View>
			<NumberStepper label="Semanas" value={weeks} min={1} max={Math.max(1, maxWeeks)} onChange={setWeeks} disabled={sending} />
		</View>
	);

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader step title="Nuevo anuncio" subtitle={business?.name} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{!data ? (
				<Waiting failed={quote.error} onRetry={quote.reload} />
			) : (
				<>
					<FormScrollView ref={validation.scrollRef as any} contentContainerStyle={[styles.content, wide && styles.split]}>
						{data.zones === 0 && <Note warning>Agrega tus zonas de entrega antes de anunciarte.</Note>}
						{wide ? fields : preview}
						{wide ? preview : fields}
					</FormScrollView>
					<StickyFooter notice={validation.notice} bar>
						<PrimaryButton title="Enviar a revisión" loading={sending} disabled={!start || short || data.zones === 0} onPress={send} />
					</StickyFooter>
				</>
			)}
			<AnimatedModal visible={calendar} onRequestClose={() => setCalendar(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<MonthCalendar
						selected={offerUntil ? fromDay(offerUntil) : null}
						minDate={start ? fromDay(start) : undefined}
						onSelect={(date) => {
							setOfferUntil(toDay(date));
							setCalendar(false);
						}}
					/>
				</View>
			</AnimatedModal>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 20 },
	split: { flexDirection: "row", alignItems: "flex-start" },
	// En teléfono ocupan el ancho; lado a lado se lo reparten.
	column: { flexGrow: 1, flexBasis: "auto", flexShrink: 1, gap: Spacing.sm, minWidth: 0 },
	gap: { gap: Spacing.sm },
	sheet: { borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg },
});
