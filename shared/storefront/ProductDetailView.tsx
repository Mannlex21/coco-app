import { OptionRow } from "@coco/shared/components/OptionRow";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { Chip } from "@coco/shared/components/Chip";
import { FieldError } from "@coco/shared/components/FieldError";
import { ActivityIndicator, Animated, Image, ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { Children, useRef, useState, type ComponentRef, type ReactNode, useEffect } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@coco/shared/components/Typography";
import { NoteButton } from "@coco/shared/components/NoteButton";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PRODUCT_TAGS } from "@coco/shared/core/entities/Product";
import type { Business } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { ImageViewer } from "./ImageViewer";
import { ProductImage } from "./ProductImage";
import { SectionTabs, STICKY_BAR_HEIGHT, StorefrontStickyBar, TABS_ROW_HEIGHT } from "./StorefrontStickyBar";
import { amountLabel, attachmentTitle, isVariantOrderable } from "@coco/shared/core/productOptions";
import { formatMoney } from "./format";
import { productBlockReason } from "./productAvailability";
import { StorefrontRoundButton } from "./StorefrontHeader";
import type { CatalogProduct } from "./useBusinessCatalog";
import type { CrossSellGroup } from "./useProductDetail";
import type { ProductSelection } from "./useProductSelection";

/** Lado del botón cuadrado de StorefrontRoundButton. */
const BACK_SIZE = 36;
/** Cuánto sube la hoja sobre la foto (igual que en la página del negocio). */
const SHEET_RADIUS = 24;
/** Recorrido de scroll (px) en el que la barra fija pasa de invisible a completa. */
const FADE_DISTANCE = 60;
/** Ancho máximo del contenido en tablet. */
const CONTENT_MAX_WIDTH = 640;

interface Props {
	business: Business;
	product: CatalogProduct | null;
	crossSells: CrossSellGroup[];
	loading: boolean;
	error: string | null;
	selection: ProductSelection;
	onBack: () => void;
	/** Botón «Compartir» sobre la portada. Sin esto no se muestra (vista previa). */
	onShare?: () => void;
	/** Abre la página de un recomendado. */
	onOpenSuggested: (p: CatalogProduct) => void;
	/** «+» de un recomendado. Sin esto no hay botones de carrito (vista previa). */
	onQuickAdd?: (p: CatalogProduct) => void;
	/** Recomendados ya agregados desde esta página (muestran palomita). */
	added?: string[];
	/** Pie fijo bajo el contenido: cantidad y «Agregar al carrito» en app-clientes. */
	footer?: ReactNode;
	/** Selector de archivos del producto (app-clientes). Sin él solo se avisa qué pide. */
	attachmentSlot?: ReactNode;
	/** Cuánto pedir de un producto por peso o medida (app-clientes). */
	amountSlot?: ReactNode;
	/** Bandera «Reportar» junto a «Compartir» (app-clientes; la vista previa no la pone). */
	onReport?: () => void;
	/** Hoja y aviso del reporte: van fuera del scroll. */
	reportSlot?: ReactNode;
	/** Momento del último intento fallido: marca lo que falta y sube al primer obligatorio pendiente. */
	errorAt?: number;
	/** Acomodo del cliente en pantallas grandes: opciones a dos columnas y, en `wide`, foto a un lado. */
	layout?: "tablet" | "wide";
	/** Margen de la barra de estado; 0 si encima ya hay un encabezado (vista previa). */
	topInset?: number;
}

/**
 * Página de un producto como la ve el cliente: foto, datos, opciones, instrucciones especiales y las ventas
 * cruzadas que recomienda el negocio. La usan app-clientes (con carrito en el pie) y la vista previa de
 * app-negocios (sin carrito).
 */
export const ProductDetailView = ({
	business,
	product,
	crossSells,
	loading,
	error,
	selection,
	onBack,
	onShare,
	onOpenSuggested,
	onQuickAdd,
	added = [],
	footer,
	attachmentSlot,
	amountSlot,
	onReport,
	reportSlot,
	errorAt,
	layout,
	topInset,
}: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	// Misma altura que los botones sobre la portada de la página del negocio (StorefrontHeader).
	const backTop = Math.max((topInset ?? insets.top) - 30, Spacing.sm);
	// URLs cuyas fotos no cargaron: salen del carrusel; si no queda ninguna se muestra la imagen por defecto.
	const [failedImages, setFailedImages] = useState<string[]>([]);
	const { width } = useWindowDimensions();
	const wide = layout === "wide";
	const heroHeight = useIsTablet() ? 340 : 220;
	// Foto a la vista en el carrusel; vuelve a la primera cuando cambia la principal (otra opción).
	const [photo, setPhoto] = useState({ first: "", index: 0 });
	const [viewing, setViewing] = useState<number | null>(null);
	const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
	const fade = useRef(new Animated.Value(0)).current;
	const [collapsed, setCollapsed] = useState(false);
	const [activeIndex, setActiveIndex] = useState(0);
	// Posiciones para saltar a cada grupo de opciones: hoja, columna de contenido y bloque dentro de ella.
	const sheetY = useRef(0);
	const columnY = useRef(0);
	const blockY = useRef<number[]>([]);
	const tabsY = useRef(0);
	// Las pestañas del contenido llegaron a la barra: desde ahí se ven las de la barra y no las dos.
	const [stuck, setStuck] = useState(false);
	// Grupo tocado: queda marcado hasta que el usuario vuelva a arrastrar.
	const pinned = useRef(false);

	const jumpToPending = useRef<() => void>(undefined);
	useEffect(() => {
		if (errorAt) jumpToPending.current?.();
	}, [errorAt]);

	if (loading || !product) {
		return (
			<View style={[styles.centered, { backgroundColor: colors.surfaceLight }]}>
				<BackButton onPress={onBack} top={backTop} />
				{loading ? (
					<ActivityIndicator size="large" color={colors.clientBg} />
				) : (
					<Text style={{ color: colors.textSecondaryLight, textAlign: "center", padding: Spacing.lg }}>
						{error ?? "Este producto ya no está disponible."}
					</Text>
				)}
			</View>
		);
	}

	const blocked = productBlockReason(business, product);
	const isService = product.kind === "service";
	const variant = selection.variant;
	const price = variant?.price ?? product.price;
	const step = amountLabel(product.saleUnit, product.unitStep);
	// Foto de la opción elegida (o del primer valor con foto), luego la principal y las adicionales.
	const variantImage =
		variant?.imageUrl ?? product.variants.find((v) => v.value1 === selection.values[0] && v.imageUrl)?.imageUrl;
	const photos = [variantImage, product.imageUrl, ...product.extraImages].filter(
		(u, i, all): u is string => !!u && all.indexOf(u) === i,
	);
	const images = photos.filter((u) => !failedImages.includes(u));
	const hasHero = photos.length > 0;

	const attributes = product.variants.length > 0 ? product.variantNames : [];
	const titles = [...attributes, ...product.groups.map((g) => g.name)];
	const pending = [
		...attributes.map((_, i) => !selection.values[i]),
		...product.groups.map((g) => (selection.picked[g.id]?.length ?? 0) < g.minSelectable),
	];
	// Con un solo grupo no hay nada entre qué saltar.
	const tabs = titles.length > 1 ? titles : [];
	// Los íconos de la barra quedan a la altura de los botones sobre la foto (ver BusinessDetailScreen).
	const barInset = backTop - 6;
	// En `wide` las pestañas se quedan en la columna: no hay barra fija que compensar.
	const barTotal = wide ? 0 : barInset + STICKY_BAR_HEIGHT;
	const topOf = (i: number) => sheetY.current + columnY.current + (blockY.current[i] ?? 0);

	const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
		const y = e.nativeEvent.contentOffset.y;
		// La barra aparece cuando el nombre del producto empieza a ocultarse bajo la barra de estado.
		const t = (y - (sheetY.current + Spacing.sm - barInset)) / FADE_DISTANCE;
		const v = Math.min(1, Math.max(0, t));
		const reached = !wide && tabs.length > 0 && y >= sheetY.current + columnY.current + tabsY.current - (barTotal - TABS_ROW_HEIGHT);
		setStuck(reached);
		fade.setValue(reached ? 1 : v);
		setCollapsed(reached || v > 0.3);
		if (pinned.current) return;
		let active = 0;
		tabs.forEach((_, i) => {
			if (topOf(i) - barTotal <= y + 1) active = i;
		});
		setActiveIndex(active);
	};

	const selectTab = (i: number) => {
		pinned.current = true;
		setActiveIndex(i);
		scrollRef.current?.scrollTo({ y: Math.max(0, topOf(i) - barTotal), animated: true });
	};

	jumpToPending.current = () => {
		const first = pending.indexOf(true);
		if (first >= 0) scrollRef.current?.scrollTo({ y: Math.max(0, topOf(first) - barTotal), animated: true });
	};

	const page = photo.first === images[0] ? photo.index : 0;
	const onBlockLayout = (i: number) => (e: { nativeEvent: { layout: { y: number } } }) => {
		blockY.current[i] = e.nativeEvent.layout.y;
	};

	const sheet = (
		<View
			onLayout={(e) => (sheetY.current = e.nativeEvent.layout.y)}
			style={[styles.sheet, !wide && hasHero && styles.sheetOverImage, { backgroundColor: colors.backgroundLight }]}
		>
		<View style={[styles.column, layout && styles.columnLarge]} onLayout={(e) => (columnY.current = e.nativeEvent.layout.y)}>
		<View style={styles.section}>
			<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{product.name}</Text>
			<View style={styles.priceRow}>
				<Text style={[styles.price, { color: colors.textPrimaryLight }]}>
					{product.priceType === "estimated" ? "Desde " : ""}
					{formatMoney(price)}
					{step ? ` / ${step}` : ""}
				</Text>
				{product.compareAtPrice != null && product.compareAtPrice > price && (
					<Text style={{ color: colors.textSecondaryLight, textDecorationLine: "line-through" }}>
						{formatMoney(product.compareAtPrice)}
					</Text>
				)}
			</View>
			{variant?.price == null &&
				product.priceTiers.map((t) => (
					<Text key={t.min} style={{ color: colors.success, fontWeight: FontWeight.semibold }}>
						Desde {step ? amountLabel(product.saleUnit, t.min * product.unitStep) : `${t.min} piezas`}:{" "}
						{formatMoney(t.price)} {step ? `/ ${step}` : "c/u"}
					</Text>
				))}
			{product.leadTimeHours != null && (
				<Text style={{ color: colors.warning, fontWeight: FontWeight.semibold }}>
					Por encargo: pídelo con {product.leadTimeHours} h de anticipación. Eliges fecha y hora al confirmar.
				</Text>
			)}
			{!!product.description && (
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.md }}>{product.description}</Text>
			)}
			<View style={styles.chips}>
				{product.tags.map((tag) => (
					<Chip key={tag} label={PRODUCT_TAGS.find((t) => t.value === tag)?.label ?? tag} />
				))}
				{product.calories != null && (
					<Chip label={`${product.calories} cal`} />
				)}
			</View>
			{!!blocked && (
				<Text style={{ color: colors.error, fontWeight: FontWeight.semibold }}>{blocked}</Text>
			)}
		</View>

		{!!amountSlot && <View style={[styles.block, { borderTopColor: colors.borderLight }]}>{amountSlot}</View>}

		{tabs.length > 0 && (
			<View
				onLayout={(e) => (tabsY.current = e.nativeEvent.layout.y)}
				pointerEvents={stuck ? "none" : "auto"}
				style={{ opacity: stuck ? 0 : 1 }}
			>
				<SectionTabs titles={tabs} pending={pending} activeIndex={activeIndex} onSelect={selectTab} />
			</View>
		)}

		{attributes.map((name, index) => {
				const options = [...new Set(product.variants.map((v) => (index === 0 ? v.value1 : v.value2)))].filter(
					(o): o is string => !!o,
				);
				return (
					<View key={name} onLayout={onBlockLayout(index)} style={[styles.block, { borderTopColor: colors.borderLight }]}>
						<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>{name}</Text>
						<FieldError flush message={errorAt && pending[index] ? `Elige ${name.toLowerCase()}` : null} />
						<View style={styles.chips}>
							{options.map((option) => {
								const on = selection.values[index] === option;
								// Tachado si no queda ninguna combinación disponible con lo ya elegido en el otro atributo.
								const other = selection.values[1 - index];
								const available = product.variants.some(
									(v) =>
										(index === 0 ? v.value1 : v.value2) === option &&
										(!other || (index === 0 ? v.value2 : v.value1) === other) &&
										isVariantOrderable(v),
								);
								return (
									<TouchableOpacity
										key={option}
										onPress={() => selection.setValue(index, option)}
										style={[styles.value, { backgroundColor: colors.surfaceLight, borderColor: on ? colors.clientBg : colors.borderLight }]}
										accessibilityRole="button"
										accessibilityState={{ selected: on }}
									>
										<Text
											style={{
												color: available ? colors.textPrimaryLight : colors.textSecondaryLight,
												textDecorationLine: available ? "none" : "line-through",
												fontWeight: on ? FontWeight.bold : FontWeight.regular,
											}}
										>
											{option}
										</Text>
									</TouchableOpacity>
								);
							})}
						</View>
					</View>
				);
			})}

		{product.groups.map((g, i) => (
			<View key={g.id} onLayout={onBlockLayout(attributes.length + i)} style={[styles.block, { borderTopColor: colors.borderLight }]}>
				<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>
					{g.name}
					<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.regular, fontSize: FontSize.sm }}>
						{g.minSelectable > 0 ? " · Obligatorio" : " · Opcional"}
						{g.maxSelectable > 1 ? ` · hasta ${g.maxSelectable}` : ""}
					</Text>
				</Text>
				{g.minSelectable > 0 && (
					<FieldError
						flush
						message={errorAt && pending[attributes.length + i] ? `Elige ${g.minSelectable > 1 ? `${g.minSelectable} opciones` : "una opción"}` : null}
					/>
				)}
				<Choices columns={!!layout}>
				{g.choices.map((c) => {
					const on = (selection.picked[g.id] ?? []).includes(c.id);
					return (
						<OptionRow
							key={c.id}
							type={g.maxSelectable === 1 ? "radio" : "check"}
							label={c.name}
							media={c.imageUrl ? <ProductImage uri={c.imageUrl} style={styles.optionImage} iconSize={24} /> : null}
							trailing={c.extraPrice ? `+${formatMoney(c.extraPrice)}` : undefined}
							selected={on}
							onPress={() => selection.toggle(g.id, c.id, g.maxSelectable)}
						/>
					);
				})}
				</Choices>
			</View>
		))}

		{!isService && product.allowNote && (
			<View style={[styles.block, { borderTopColor: colors.borderLight }]}>
				<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>Instrucciones especiales</Text>
				<NoteButton
					title="Instrucciones especiales"
					placeholder="Agrega una nota"
					value={selection.note}
					onChange={selection.setNote}
					maxLength={200}
					hint="Es posible que se cobren extras."
				/>
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
					Es posible que se cobren extras.
				</Text>
			</View>
		)}

		{/* Los adjuntos van al final: la lista de archivos puede crecer bastante. */}
		{!!product.attachmentKind && (
			<View style={[styles.block, { borderTopColor: colors.borderLight }]}>
				{attachmentSlot ?? (
					<Text style={{ color: colors.textSecondaryLight }}>
						Pide adjuntar: {attachmentTitle(product)} ({product.attachmentRequired ? "obligatorio" : "opcional"}).
					</Text>
				)}
			</View>
		)}

		{crossSells.map((group) => (
			<CrossSellSection
				key={group.id}
				group={group}
				business={business}
				added={added}
				onOpen={onOpenSuggested}
				onAdd={onQuickAdd}
			/>
		))}
		</View>
		</View>
	);

	const viewer = viewing !== null && <ImageViewer images={images} start={viewing} onClose={() => setViewing(null)} />;
	const headButtons = (
		<View style={styles.headButtons}>
			{onShare && <StorefrontRoundButton icon="share-social-outline" label="Compartir producto" onPress={onShare} />}
			{onReport && <StorefrontRoundButton icon="flag-outline" label="Reportar producto" onPress={onReport} />}
		</View>
	);

	if (wide) {
		return (
			<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
				<View style={styles.wide}>
					<View style={styles.media}>
						<View style={styles.mediaHead}>
							<StorefrontRoundButton icon="arrow-back" label="Regresar" onPress={onBack} />
							{headButtons}
						</View>
						{images.length > 0 ? (
							<TouchableOpacity activeOpacity={0.9} onPress={() => setViewing(page)} accessibilityRole="imagebutton" accessibilityLabel="Ver la foto en pantalla completa">
								<Image source={{ uri: images[page] }} style={styles.mediaImage} onError={() => setFailedImages((prev) => [...prev, images[page]])} />
							</TouchableOpacity>
						) : (
							<ProductImage style={styles.mediaImage} iconSize={96} />
						)}
						{images.length > 1 && (
							<View style={styles.thumbs}>
								{images.map((uri, i) => (
									<TouchableOpacity
										key={uri}
										onPress={() => setPhoto({ first: images[0], index: i })}
										style={[styles.thumbButton, { borderColor: i === page ? colors.textPrimaryLight : colors.borderLight }]}
										accessibilityRole="button"
										accessibilityLabel={`Foto ${i + 1} de ${images.length}`}
									>
										<Image source={{ uri }} style={styles.thumbImage} />
									</TouchableOpacity>
								))}
							</View>
						)}
					</View>
					<View style={{ flex: 1 }}>
						<ScrollView ref={scrollRef} onScroll={onScroll} onScrollBeginDrag={() => (pinned.current = false)} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Spacing.xl }}>
							{sheet}
						</ScrollView>
						{footer}
					</View>
				</View>
				{viewer}
				{reportSlot}
			</SoftKeyboardAvoidingView>
		);
	}

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<View style={{ flex: 1 }}>
			<StorefrontStickyBar
				name={product.name}
				topInset={barInset}
				opacity={fade}
				interactive={collapsed}
				titles={tabs}
				pending={pending}
				tabsHidden={!stuck}
				activeIndex={activeIndex}
				onSelect={selectTab}
				onBack={onBack}
				action={onShare && { icon: "share-social-outline", label: "Compartir producto", onPress: onShare }}
				extraAction={onReport && { icon: "flag-outline", label: "Reportar producto", onPress: onReport }}
			/>
			<ScrollView
				ref={scrollRef}
				onScroll={onScroll}
				onScrollBeginDrag={() => (pinned.current = false)}
				scrollEventThrottle={16}
				keyboardShouldPersistTaps="handled"
				showsVerticalScrollIndicator={false}
				// Con pie, éste ya libera la barra del sistema; sin pie (vista previa) el contenido la libera por su cuenta.
				contentContainerStyle={{ paddingBottom: Spacing.xl + (footer ? 0 : insets.bottom) }}
			>
				<View>
					{images.length > 0 ? (
						// Con varias fotos se deslizan; la llave regresa a la primera al cambiar de opción.
						<ScrollView
							key={images[0]}
							horizontal
							pagingEnabled
							showsHorizontalScrollIndicator={false}
							onMomentumScrollEnd={(e) => setPhoto({ first: images[0], index: Math.round(e.nativeEvent.contentOffset.x / width) })}
						>
							{images.map((uri, i) => (
								<TouchableOpacity key={uri} activeOpacity={0.9} onPress={() => setViewing(i)} accessibilityRole="imagebutton" accessibilityLabel={`Ver foto ${i + 1} en pantalla completa`}>
									<Image source={{ uri }} style={{ width, height: heroHeight }} onError={() => setFailedImages((prev) => [...prev, uri])} />
								</TouchableOpacity>
							))}
						</ScrollView>
					) : hasHero ? (
						<ProductImage style={{ width, height: heroHeight }} iconSize={72} />
					) : (
						// Sin imagen no se reserva espacio para ella: solo la franja del botón de regresar.
						<View style={{ height: backTop + BACK_SIZE + Spacing.sm }} />
					)}
					{images.length > 1 && (
						<View style={[styles.photoCount, { backgroundColor: colors.scrim }]}>
							<Text style={{ color: colors.white, fontSize: FontSize.xs, fontWeight: FontWeight.semibold }}>
								{page + 1} de {images.length}
							</Text>
						</View>
					)}
					<BackButton onPress={onBack} top={backTop} />
					<View style={[styles.shareBtn, { top: backTop }]}>{headButtons}</View>
				</View>

				{sheet}
			</ScrollView>
			</View>
			{footer}
			{viewer}
			{reportSlot}
		</SoftKeyboardAvoidingView>
	);
};

/** Opciones de un grupo: en tablet van a dos columnas; en teléfono, una debajo de otra como siempre. */
const Choices = ({ columns, children }: { columns: boolean; children: React.ReactNode }) =>
	columns ? (
		<View style={styles.choices}>
			{Children.map(children, (child) => <View style={styles.choice}>{child}</View>)}
		</View>
	) : (
		<>{children}</>
	);

/** Mismo botón que la portada de la página del negocio, flotando arriba a la izquierda. */
const BackButton = ({ onPress, top }: { onPress: () => void; top: number }) => (
	<View style={[styles.back, { top }]}>
		<StorefrontRoundButton icon="arrow-back" label="Regresar" onPress={onPress} />
	</View>
);

const CrossSellSection = ({
	group,
	business,
	added,
	onOpen,
	onAdd,
}: {
	group: CrossSellGroup;
	business: Business;
	added: string[];
	onOpen: (p: CatalogProduct) => void;
	/** Sin `onAdd` los recomendados no llevan el botón «+» (vista previa). */
	onAdd?: (p: CatalogProduct) => void;
}) => {
	const { colors } = useTheme();

	const plus = (p: CatalogProduct, blocked: string | null, style?: object) =>
		blocked || !onAdd ? null : (
			<TouchableOpacity
				style={[styles.plus, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }, style]}
				onPress={() => onAdd(p)}
				hitSlop={6}
				accessibilityLabel={`Agregar ${p.name}`}
			>
				<Ionicons
					name={added.includes(p.id) ? "checkmark" : "add"}
					size={22}
					color={added.includes(p.id) ? colors.clientBg : colors.textPrimaryLight}
				/>
			</TouchableOpacity>
		);

	return (
		<View style={[styles.block, { borderTopColor: colors.borderLight }]}>
			<Text style={[styles.blockTitle, { color: colors.textPrimaryLight }]}>{group.title}</Text>
			{group.layout === "grid" ? (
				<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
					{group.items.map((p) => {
						const blocked = productBlockReason(business, p);
						return (
							<TouchableOpacity key={p.id} style={styles.card} onPress={() => onOpen(p)} activeOpacity={0.8}>
								<View style={[styles.cardImage, { backgroundColor: colors.inputBg }]}>
									<ProductImage uri={p.imageUrl} style={styles.cardImage} />
									{plus(p, blocked, styles.plusOnCard)}
								</View>
								<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }} numberOfLines={2}>
									{p.name}
								</Text>
								<Text style={{ color: blocked ? colors.error : colors.textSecondaryLight }}>
									{blocked ?? formatMoney(p.price)}
								</Text>
							</TouchableOpacity>
						);
					})}
				</ScrollView>
			) : (
				group.items.map((p, i) => {
					const blocked = productBlockReason(business, p);
					return (
						<TouchableOpacity
							key={p.id}
							style={[
								styles.suggested,
								i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight },
							]}
							onPress={() => onOpen(p)}
							activeOpacity={0.7}
						>
							<View style={[styles.thumb, { backgroundColor: colors.inputBg }]}>
								<ProductImage uri={p.imageUrl} style={styles.thumb} iconSize={28} />
							</View>
							<View style={{ flex: 1, gap: 2 }}>
								<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }} numberOfLines={2}>
									{p.name}
								</Text>
								<Text style={{ color: blocked ? colors.error : colors.textSecondaryLight }}>
									{blocked ?? formatMoney(p.price)}
								</Text>
							</View>
							{plus(p, blocked)}
						</TouchableOpacity>
					);
				})
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	centered: { flex: 1, alignItems: "center", justifyContent: "center" },
	sheet: { paddingTop: Spacing.sm },
	sheetOverImage: { marginTop: -SHEET_RADIUS, borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS },
	column: { width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center" },
	columnLarge: { maxWidth: 800 },
	wide: { flex: 1, flexDirection: "row", width: "100%", maxWidth: 1200, alignSelf: "center" },
	media: { width: "44%", padding: Spacing.lg, gap: Spacing.md },
	mediaHead: { flexDirection: "row", justifyContent: "space-between" },
	mediaImage: { width: "100%", aspectRatio: 1, maxHeight: 480, borderRadius: BorderRadius.lg },
	thumbs: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
	thumbButton: { borderWidth: 2, borderRadius: BorderRadius.md, overflow: "hidden" },
	thumbImage: { width: 64, height: 64 },
	choices: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: Spacing.sm },
	choice: { width: "49%" },
	back: { position: "absolute", left: Spacing.md },
	shareBtn: { position: "absolute", right: Spacing.md },
	headButtons: { flexDirection: "row", gap: Spacing.sm },
	section: { padding: Spacing.md, gap: Spacing.sm },
	title: { fontSize: FontSize.xxl, fontWeight: FontWeight.bold },
	priceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: Spacing.sm },
	price: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
	block: { padding: Spacing.md, gap: Spacing.sm, borderTopWidth: 2 },
	blockTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	optionName: { flex: 1, fontSize: FontSize.md },
	optionImage: { width: 48, height: 48, borderRadius: BorderRadius.sm },
	value: { minWidth: 48, alignItems: "center", paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.md },
	photoCount: { position: "absolute", right: Spacing.sm, bottom: SHEET_RADIUS + Spacing.sm, paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.sm },
	suggested: { flexDirection: "row", alignItems: "center", gap: Spacing.md, paddingVertical: Spacing.sm },
	thumb: { width: 64, height: 64, borderRadius: BorderRadius.sm, overflow: "hidden" },
	plus: {
		width: 36,
		height: 36,
		borderRadius: 18,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: StyleSheet.hairlineWidth,
	},
	plusOnCard: { position: "absolute", right: Spacing.xs, bottom: Spacing.xs },
	card: { width: 150, gap: 2 },
	cardImage: { width: 150, height: 150, borderRadius: BorderRadius.md, overflow: "hidden" },
});
