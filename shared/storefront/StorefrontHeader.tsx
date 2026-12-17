import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { FULFILLMENT_LABELS } from "@coco/shared/constants";
import type { Business } from "@coco/shared/core/entities";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import { usePlatformSettings, shippingSummary, useDeliveryFeeHints } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { formatMoney } from "./format";
import { ImageViewer } from "./ImageViewer";

const SHEET_RADIUS = 24;

interface Props {
	business: Business;
	/** Inset superior de la pantalla (la portada se estira bajo la barra de estado). */
	topInset: number;
	/** Acción a la izquierda de la portada (p. ej. volver o cerrar). */
	left?: ReactNode;
	/** Acciones a la derecha de la portada. */
	right?: ReactNode;
	/** Distancia desde el inicio del encabezado hasta donde arranca el título (junto a la foto de perfil). */
	onTitleY?: (y: number) => void;
}

/** Portada, foto, nombre, giro, descripción y datos del negocio: lo primero que ve el cliente. */
export const StorefrontHeader = ({ business, topInset, left, right, onTitleY }: Props) => {
	const { colors } = useTheme();
	const isTablet = useIsTablet();
	// En tablet la portada y la foto de perfil son más grandes: en una pantalla ancha las de teléfono se ven pequeñas.
	const coverHeight = isTablet ? 220 : 108;
	const avatarSize = isTablet ? 80 : 56;
	// La fila de foto y título arranca justo donde termina la portada (la hoja sube SHEET_RADIUS y su relleno superior lo compensa).
	const titleY = coverHeight + topInset;
	useEffect(() => {
		onTitleY?.(titleY);
	}, [onTitleY, titleY]);
	const { categoryLabel } = useCatalogs();
	const deliverySettings = usePlatformSettings("delivery_");
	const feeHints = useDeliveryFeeHints([business.id]);
	// Portada y foto de perfil se abren a pantalla completa; las de por defecto no.
	const [failed, setFailed] = useState<string[]>([]);
	const [viewing, setViewing] = useState<string | null>(null);
	const photos = [business.coverUrl, business.logoUrl].filter((u): u is string => !!u && !failed.includes(u));
	const canView = (url?: string) => !!url && photos.includes(url);
	const onFail = (url?: string) => url && setFailed((prev) => [...prev, url]);
	const modes = business.fulfillmentModes;
	const sellsProducts = modes.includes("delivery") || modes.includes("pickup");
	const sellsServices = modes.includes("service");

	return (
		<View>
			<View style={[styles.cover, { backgroundColor: colors.clientBg, height: coverHeight + topInset }]}>
				<TouchableOpacity
					style={StyleSheet.absoluteFill}
					activeOpacity={0.9}
					disabled={!canView(business.coverUrl)}
					onPress={() => setViewing(business.coverUrl!)}
					accessibilityRole="imagebutton"
					accessibilityLabel="Ver la portada en pantalla completa"
				>
					<BusinessImage kind="cover" uri={business.coverUrl} style={StyleSheet.absoluteFill} onFail={() => onFail(business.coverUrl)} />
				</TouchableOpacity>
				<View pointerEvents="box-none" style={[styles.coverBar, { paddingTop: Math.max(topInset - 30, Spacing.sm) }]}>
					{left ?? <View />}
					<View style={styles.coverActions}>{right}</View>
				</View>
			</View>
			<View style={[styles.info, { backgroundColor: colors.backgroundLight }]}>
				<View style={styles.identity}>
					{/* Foto de perfil: dentro de la hoja, con el mismo margen arriba y a la izquierda y el mismo redondeo que la hoja. */}
					<TouchableOpacity
						activeOpacity={0.9}
						disabled={!canView(business.logoUrl)}
						onPress={() => setViewing(business.logoUrl!)}
						accessibilityRole="imagebutton"
						accessibilityLabel="Ver la foto del negocio en pantalla completa"
						style={[
							styles.avatar,
							{
								width: avatarSize,
								height: avatarSize,
								borderRadius: SHEET_RADIUS,
								backgroundColor: colors.backgroundLight,
							},
						]}>
						<BusinessImage kind="logo" uri={business.logoUrl} style={StyleSheet.absoluteFill} onFail={() => onFail(business.logoUrl)} />
					</TouchableOpacity>
					<View style={styles.identityText}>
						<Text numberOfLines={1} style={[styles.name, { color: colors.textPrimaryLight }]}>{business.name}</Text>
						<Text numberOfLines={1} style={{ color: colors.textSecondaryLight }}>{categoryLabel(business.category)}</Text>
					</View>
				</View>
				{!!business.description && (
					<Text numberOfLines={2} style={{ color: colors.textSecondaryLight }}>{business.description}</Text>
				)}
				<View style={styles.chips}>
					<Chip
						text={business.isOpen ? "Abierto" : "Cerrado"}
						fg={business.isOpen ? colors.success : colors.error}
						bg={business.isOpen ? colors.successLight : colors.errorLight}
					/>
					{modes.map((m) => (
						<Chip key={m} text={FULFILLMENT_LABELS[m]} fg={colors.clientBg} bg={colors.clientLight} />
					))}
					{modes.includes("delivery") && (
						<Chip text={shippingSummary(business, feeHints[business.id], deliverySettings)} fg={colors.textPrimaryLight} bg={colors.inputBg} />
					)}
					{sellsProducts && business.minOrder > 0 && (
						<Chip text={`Mínimo ${formatMoney(business.minOrder)}`} fg={colors.textPrimaryLight} bg={colors.inputBg} />
					)}
					{sellsProducts && (
						<Chip text={`${business.prepTimeMinutes} min de preparación`} fg={colors.textPrimaryLight} bg={colors.inputBg} />
					)}
					{sellsServices && business.depositRequired && business.depositAmount > 0 && (
						<Chip text={`Apartado hasta ${formatMoney(business.depositAmount)}`} fg={colors.textPrimaryLight} bg={colors.inputBg} />
					)}
				</View>
				{!business.isOpen && sellsProducts && (
					<Text style={{ color: colors.warning, marginTop: Spacing.sm, fontSize: FontSize.sm }}>
						Por ahora está cerrado: puedes ver el menú, pero no hacer pedidos.
					</Text>
				)}
			</View>
			{viewing !== null && <ImageViewer images={photos} start={photos.indexOf(viewing)} onClose={() => setViewing(null)} />}
		</View>
	);
};

/** Botón cuadrado translúcido sobre la portada. */
export const StorefrontRoundButton = ({
	icon,
	label,
	onPress,
	tint = "textOnPrimary",
}: {
	icon: React.ComponentProps<typeof Ionicons>["name"];
	label: string;
	onPress: () => void;
	/** Clave de la paleta del ícono. */
	tint?: "textOnPrimary" | "error";
}) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity
			onPress={onPress}
			style={[styles.round, { backgroundColor: colors.scrim }]}
			hitSlop={6}
			accessibilityLabel={label}
		>
			<Ionicons name={icon} size={20} color={colors[tint]} />
		</TouchableOpacity>
	);
};

const Chip = ({ text, fg, bg }: { text: string; fg: string; bg: string }) => (
	<View style={[styles.chip, { backgroundColor: bg }]}>
		<Text style={{ color: fg, fontSize: FontSize.xs, fontWeight: FontWeight.semibold }}>{text}</Text>
	</View>
);

const styles = StyleSheet.create({
	cover: { height: 140, justifyContent: "flex-start", overflow: "hidden" },
	coverBar: { flexDirection: "row", justifyContent: "space-between", padding: Spacing.md },
	coverActions: { flexDirection: "row", gap: Spacing.sm },
	round: { width: 36, height: 36, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	// La hoja blanca sube sobre la portada con las esquinas superiores redondeadas.
	info: {
		padding: Spacing.lg,
		paddingTop: Spacing.lg,
		gap: 2,
		marginTop: -SHEET_RADIUS,
		borderTopLeftRadius: SHEET_RADIUS,
		borderTopRightRadius: SHEET_RADIUS,
	},
	avatar: {
		width: 80,
		height: 80,
		borderRadius: BorderRadius.xl,
		overflow: "hidden",
		// Sombra para que se separe de la portada (sobre todo cuando ambas son las imágenes por defecto).
		elevation: 4,
		shadowColor: "#000",
		shadowOpacity: 0.18,
		shadowRadius: 6,
		shadowOffset: { width: 0, height: 2 },
	},
	identity: { flexDirection: "row", alignItems: "center", gap: Spacing.md, marginBottom: Spacing.xs },
	identityText: { flex: 1, gap: 2 },
	name: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs, marginTop: Spacing.sm },
	chip: { paddingHorizontal: Spacing.sm, paddingVertical: 3, borderRadius: BorderRadius.md },
});
