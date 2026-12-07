import {
	ActivityIndicator,
	Image,
	Linking,
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute } from "@react-navigation/native";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { FULFILLMENT_LABELS, SERVICE_PLACE_LABELS } from "@coco/shared/constants";
import type { Business } from "@coco/shared/core/entities";
import { useCatalogs } from "@coco/shared/hooks/supabase/useCatalogs";
import { usePlatformSettings, shippingSummary } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { useBusinessById } from "@/hooks/useBusinessDirectory";
import { formatMoney } from "@/utils/orderUi";

const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const BusinessInfoScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { businessId } = useRoute<any>().params as { businessId: string };
	const { business, loading, error } = useBusinessById(businessId);

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title="Información de la tienda" onBack={() => navigation.goBack()} />
			{business ? (
				<Info business={business} />
			) : loading ? (
				<ActivityIndicator color={colors.clientBg} style={{ marginTop: Spacing.xl }} />
			) : (
				<Text style={{ color: colors.textSecondaryLight, textAlign: "center", padding: Spacing.xl }}>
					{error ?? "Este negocio ya no está disponible."}
				</Text>
			)}
		</View>
	);
};

const Info = ({ business }: { business: Business }) => {
	const { colors } = useTheme();
	const { categoryLabel } = useCatalogs();
	const deliverySettings = usePlatformSettings("delivery_");
	const modes = business.fulfillmentModes;
	const phone = business.phone?.replace(/\D/g, "") ?? "";
	const hoursByDay = new Map(business.openingHours.map((d) => [d.day, d]));
	const hasHours = business.openingHours.length > 0;

	const openMaps = () =>
		Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(business.address)}`);

	return (
		<ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
			<View style={styles.head}>
				{business.logoUrl ? (
					<Image source={{ uri: business.logoUrl }} style={styles.logo} />
				) : (
					<View style={[styles.logo, { backgroundColor: colors.inputBg, alignItems: "center", justifyContent: "center" }]}>
						<Ionicons name="storefront-outline" size={30} color={colors.textSecondaryLight} />
					</View>
				)}
				<View style={{ flex: 1, gap: 2 }}>
					<Text style={[styles.name, { color: colors.textPrimaryLight }]}>{business.name}</Text>
					<Text style={{ color: colors.textSecondaryLight }}>{categoryLabel(business.category)}</Text>
					<View
						style={[styles.badge, { backgroundColor: business.isOpen ? colors.successLight : colors.errorLight }]}
					>
						<Text style={{ color: business.isOpen ? colors.success : colors.error, fontSize: FontSize.xs, fontWeight: FontWeight.semibold }}>
							{business.isOpen ? "Abierto ahora" : "Cerrado ahora"}
						</Text>
					</View>
				</View>
			</View>

			{!!business.description && <Text style={{ color: colors.textPrimaryLight }}>{business.description}</Text>}

			<Card title="Dónde estamos">
				<Text style={{ color: colors.textPrimaryLight }}>{business.address}</Text>
				<Action icon="map-outline" text="Ver en el mapa" onPress={openMaps} />
			</Card>

			{!!phone && (
				<Card title="Contacto">
					<Text style={{ color: colors.textPrimaryLight }}>{business.phone}</Text>
					<View style={styles.actions}>
						<Action icon="call-outline" text="Llamar" onPress={() => Linking.openURL(`tel:${phone}`)} />
						<Action
							icon="logo-whatsapp"
							text="WhatsApp"
							onPress={() => Linking.openURL(`https://wa.me/52${phone.slice(-10)}`)}
						/>
					</View>
				</Card>
			)}

			{hasHours && (
				<Card title="Horario de atención">
					{WEEK_ORDER.map((d) => {
						const day = hoursByDay.get(d);
						return (
							<View key={d} style={styles.hoursRow}>
								<Text style={{ color: colors.textPrimaryLight }}>{DAY_NAMES[d]}</Text>
								<Text style={{ color: day && !day.isClosed ? colors.textPrimaryLight : colors.textSecondaryLight }}>
									{day && !day.isClosed ? `${day.open} – ${day.close}` : "Cerrado"}
								</Text>
							</View>
						);
					})}
				</Card>
			)}

			<Card title="Cómo atiende">
				{modes.map((m) => (
					<Text key={m} style={{ color: colors.textPrimaryLight }}>
						• {FULFILLMENT_LABELS[m]}
					</Text>
				))}
				{modes.includes("delivery") && (
					<Text style={{ color: colors.textSecondaryLight }}>{shippingSummary(business, deliverySettings)}</Text>
				)}
				{(modes.includes("delivery") || modes.includes("pickup")) && (
					<Text style={{ color: colors.textSecondaryLight }}>Preparación: unos {business.prepTimeMinutes} min</Text>
				)}
				{business.minOrder > 0 && (
					<Text style={{ color: colors.textSecondaryLight }}>Pedido mínimo: {formatMoney(business.minOrder)}</Text>
				)}
				{modes.includes("service") && (
					<>
						<Text style={{ color: colors.textSecondaryLight }}>
							Citas: {business.servicePlaces.map((p) => SERVICE_PLACE_LABELS[p]).join(" o ")}
						</Text>
						{business.depositAmount > 0 && (
							<Text style={{ color: colors.textSecondaryLight }}>
								Apartado de {formatMoney(business.depositAmount)} por transferencia; con al menos{" "}
								{business.depositRefundDays} día(s) de anticipación te lo devuelven si cancelas.
							</Text>
						)}
					</>
				)}
				<Text style={{ color: colors.textSecondaryLight }}>Pago en efectivo al recibir.</Text>
			</Card>

			{!!business.rating && !!business.totalOrders && (
				<Card title="Calificación">
					<View style={styles.rating}>
						<Ionicons name="star" size={18} color={colors.warning} />
						<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold }}>{business.rating.toFixed(1)}</Text>
						<Text style={{ color: colors.textSecondaryLight }}>· {business.totalOrders} pedidos</Text>
					</View>
				</Card>
			)}
		</ScrollView>
	);
};

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<View style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs, fontWeight: FontWeight.bold, textTransform: "uppercase" }}>
				{title}
			</Text>
			{children}
		</View>
	);
};

const Action = ({ icon, text, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; text: string; onPress: () => void }) => {
	const { colors } = useTheme();
	return (
		<TouchableOpacity style={[styles.action, { backgroundColor: colors.clientLight }]} onPress={onPress}>
			<Ionicons name={icon} size={18} color={colors.clientBg} />
			<Text style={{ color: colors.clientBg, fontWeight: FontWeight.semibold }}>{text}</Text>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	head: { flexDirection: "row", gap: Spacing.md, alignItems: "center" },
	logo: { width: 72, height: 72, borderRadius: BorderRadius.lg },
	name: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	badge: { alignSelf: "flex-start", paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.md, marginTop: 2 },
	card: { padding: Spacing.md, gap: Spacing.xs, borderWidth: 1, borderRadius: BorderRadius.lg },
	actions: { flexDirection: "row", gap: Spacing.sm },
	action: {
		flexDirection: "row",
		alignItems: "center",
		alignSelf: "flex-start",
		gap: Spacing.xs,
		paddingHorizontal: Spacing.md,
		paddingVertical: Spacing.sm,
		borderRadius: BorderRadius.md,
	},
	hoursRow: { flexDirection: "row", justifyContent: "space-between" },
	rating: { flexDirection: "row", alignItems: "center", gap: Spacing.xs },
});
