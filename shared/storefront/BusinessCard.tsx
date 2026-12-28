import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import type { Business } from "@coco/shared/core/entities";
import type { shippingBadge } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** Cómo se ven los negocios en Inicio: lista (foto al lado) o grande (portada arriba). */
export type BusinessCardView = "list" | "cover";

export const BUSINESS_CARD_VIEWS = [
	{ value: "list" as const, label: "Lista", icon: "list" as const },
	{ value: "cover" as const, label: "Grande", icon: "image-outline" as const },
];

interface Props {
	business: Business;
	categoryName: string;
	shipping: ReturnType<typeof shippingBadge> | null;
	view: BusinessCardView;
	liked?: boolean;
	/** Paga por salir primero: la tarjeta lo dice. */
	sponsored?: boolean;
	/** Sin ella el corazón es solo de muestra (vista previa del negocio). */
	onToggleLike?: () => void;
	onPress?: () => void;
}

/**
 * Tarjeta de un negocio. Todas las de una misma vista miden lo mismo: cada dato ocupa siempre una línea
 * (se corta con «…») y lo que falta tiene un texto de relleno.
 */
export const BusinessCard = ({ business, categoryName, shipping, view, liked = false, sponsored = false, onToggleLike, onPress }: Props) => {
	const { colors } = useTheme();

	const status = (
		<View style={styles.inline}>
			<View style={[styles.dot, { backgroundColor: business.isOpen ? colors.success : colors.error }]} />
			<Text style={[styles.small, { color: business.isOpen ? colors.success : colors.error }]}>
				{business.isOpen ? "Abierto" : "Cerrado"}
			</Text>
		</View>
	);

	const heart = (
		<TouchableOpacity
			onPress={onToggleLike}
			disabled={!onToggleLike}
			hitSlop={10}
			style={[styles.heart, view !== "list" && [styles.heartFloating, { backgroundColor: colors.surfaceLight }]]}
			accessibilityRole="button"
			accessibilityLabel={liked ? "Quitar Me gusta" : "Me gusta"}
		>
			<Ionicons name={liked ? "heart" : "heart-outline"} size={20} color={liked ? colors.textPrimaryLight : colors.textSecondaryLight} />
		</TouchableOpacity>
	);

	const rating = (
		<View style={styles.inline}>
			<Ionicons name="star" size={13} color={colors.textPrimaryLight} />
			<Text style={[styles.small, { color: colors.textPrimaryLight }]}>{business.rating ? business.rating.toFixed(1) : "Nuevo"}</Text>
		</View>
	);

	// Sin envío (servicios o solo recoger) la línea dice cómo se atiende, para no dejar el hueco.
	const fee = shipping
		? shipping.label.replace(/^Envío (?!gratis)/, "")
		: business.fulfillmentModes.includes("service")
			? business.servicePlaces.includes("at_client") ? "A domicilio" : "En el local"
			: "Solo recoger";
	const freeFrom = shipping?.hint ? shipping.hint.charAt(0).toUpperCase() + shipping.hint.slice(1) : "";

	const delivery = (
		<View style={styles.inline}>
			{!!shipping && <MaterialCommunityIcons name="moped" size={17} color={shipping.free ? colors.success : colors.textPrimaryLight} />}
			<Text numberOfLines={1} style={[styles.fee, { color: shipping?.free ? colors.success : colors.textPrimaryLight }]}>
				{fee}
				{!!freeFrom && <Text style={[styles.freeFrom, { color: colors.textSecondaryLight }]}> · {freeFrom}</Text>}
			</Text>
		</View>
	);

	const closedOpacity = view === "cover" && !business.isOpen ? 0.45 : 1;

	const body = (
		<View style={[styles.body, view === "list" && styles.listBody, view === "cover" && styles.coverBody, { opacity: closedOpacity }]}>
			{view === "list" && status}
			<Text numberOfLines={1} style={[styles.name, { color: colors.textPrimaryLight }]}>
				{business.name}
			</Text>
			<View style={styles.inline}>
				<Text numberOfLines={1} style={[styles.meta, { color: colors.textSecondaryLight }]}>
					{categoryName}
				</Text>
				{rating}
			</View>
			{sponsored && view === "list" ? (
				<View style={styles.footer}>
					{delivery}
					<Text style={[styles.sponsored, { color: colors.textSecondaryLight, borderColor: colors.borderStrong }]}>Patrocinado</Text>
				</View>
			) : (
				delivery
			)}
		</View>
	);

	return (
		<TouchableOpacity
			activeOpacity={0.85}
			onPress={onPress}
			disabled={!onPress}
			style={[
				styles.card,
				view === "list" && styles.list,
				{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
			]}
		>
			{view === "cover" ? (
				<>
					<View>
						<BusinessImage kind="cover" uri={business.coverUrl} style={[styles.cover, { opacity: closedOpacity }]} />
						{sponsored && <Text style={[styles.sponsoredOnCover, { color: colors.textSecondaryLight, backgroundColor: colors.surfaceLight }]}>Patrocinado</Text>}
					</View>
					<View style={[styles.statusPill, { backgroundColor: colors.surfaceLight }]}>{status}</View>
				</>
			) : (
				<BusinessImage kind="logo" uri={business.logoUrl} style={styles.listLogo} />
			)}
			{body}
			{heart}
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	card: { borderRadius: BorderRadius.lg, borderWidth: 1, overflow: "hidden" },
	list: { flexDirection: "row", alignItems: "center", gap: Spacing.md, padding: Spacing.md },
	cover: { width: "100%", aspectRatio: 16 / 9 },
	listLogo: { width: 88, height: 88, borderRadius: BorderRadius.md },
	body: { gap: 3 },
	listBody: { flex: 1 },
	coverBody: { padding: Spacing.md },
	inline: { flexDirection: "row", alignItems: "center", gap: 5 },
	footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: Spacing.sm },
	shrink: { flexShrink: 1 },
	// Sin alto propio: la tarjeta mide lo mismo que las demás.
	sponsored: { fontSize: FontSize.xs, borderWidth: 1, borderRadius: BorderRadius.sm, paddingHorizontal: 6 },
	sponsoredOnCover: { position: "absolute", right: Spacing.sm, bottom: Spacing.sm, fontSize: FontSize.xs, borderRadius: BorderRadius.sm, paddingHorizontal: 6, paddingVertical: 2, overflow: "hidden" },
	name: { fontSize: FontSize.md, fontWeight: FontWeight.bold, paddingRight: 2 },
	meta: { flexShrink: 1, fontSize: FontSize.sm },
	small: { fontSize: FontSize.xs, fontWeight: FontWeight.semibold },
	dot: { width: 6, height: 6, borderRadius: 3 },
	fee: { flexShrink: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold },
	freeFrom: { fontSize: FontSize.xs, fontWeight: FontWeight.regular },
	heart: { alignSelf: "flex-start" },
	statusPill: {
		position: "absolute",
		top: Spacing.sm,
		left: Spacing.sm,
		height: 34,
		borderRadius: 17,
		paddingHorizontal: Spacing.md,
		justifyContent: "center",
	},
	heartFloating: {
		position: "absolute",
		top: Spacing.sm,
		right: Spacing.sm,
		width: 34,
		height: 34,
		borderRadius: 17,
		alignItems: "center",
		justifyContent: "center",
	},
});
