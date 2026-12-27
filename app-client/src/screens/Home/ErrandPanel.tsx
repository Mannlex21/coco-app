import {
	ActivityIndicator,
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useErrandTypes } from "@coco/shared/hooks/useErrandTypes";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useIsTablet, useIsWide } from "@coco/shared/hooks/useIsTablet";
import { formatMoney } from "@/utils/orderUi";

/** Tipos de mandado que puede pedir el cliente. */
export const ErrandPanel = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const { types } = useErrandTypes();
	// Tablet y computadora: tarjetas en rejilla (4 columnas en horizontal, 2 en vertical).
	const tablet = useIsTablet();
	const wide = useIsWide();
	// El flete es un servicio aparte: va al final y separado.
	const active = (types ?? []).filter((t) => t.active).sort((a, b) => Number(a.id === "freight") - Number(b.id === "freight"));

	return (
		<View style={tablet ? styles.grid : { gap: Spacing.sm }}>
			<Text style={[{ color: colors.textSecondaryLight }, tablet && styles.intro]}>
				Pide que un repartidor haga un encargo por ti: recoger, comprar, hacer fila o llevar algo. Pagas en efectivo al recibir.
			</Text>
			{!types && <ActivityIndicator color={colors.clientBg} />}
			{active.map((t) => {
				if (tablet) {
					return (
						<TouchableOpacity
							key={t.id}
							style={[styles.card, wide ? styles.quarter : styles.half, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
							onPress={() => navigation.navigate("Errand", { type: t.id })}
							activeOpacity={0.8}
							accessibilityRole="button"
						>
							<View style={[styles.icon, { backgroundColor: colors.clientLight }]}>
								<Ionicons name={t.icon as keyof typeof Ionicons.glyphMap} size={24} color={colors.clientBg} />
							</View>
							<View style={styles.cardText}>
								<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{t.label}</Text>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{t.description}</Text>
							</View>
							<View style={styles.cardFoot}>
								<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.bold, fontSize: FontSize.sm }}>Desde {formatMoney(t.minFee)}</Text>
								<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
							</View>
						</TouchableOpacity>
					);
				}
				return (
					<TouchableOpacity
						key={t.id}
						style={[styles.tile, t.id === "freight" && { marginTop: Spacing.md }, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
						onPress={() => navigation.navigate("Errand", { type: t.id })}
						activeOpacity={0.8}
					>
						<View style={[styles.icon, { backgroundColor: colors.clientLight }]}>
							<Ionicons name={t.icon as keyof typeof Ionicons.glyphMap} size={24} color={colors.clientBg} />
						</View>
						<View style={{ flex: 1 }}>
							<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{t.label}</Text>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{t.description}</Text>
						</View>
						<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>Desde {formatMoney(t.minFee)}</Text>
						<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
					</TouchableOpacity>
				);
			})}
		</View>
	);
};

const styles = StyleSheet.create({
	tile: { flexDirection: "row", alignItems: "center", gap: Spacing.md, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg },
	icon: { width: 48, height: 48, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	title: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.md },
	intro: { width: "100%" },
	card: { flexGrow: 1, gap: Spacing.sm, padding: Spacing.md, borderWidth: 1, borderRadius: BorderRadius.lg },
	quarter: { flexBasis: "22%", maxWidth: "24%" },
	half: { flexBasis: "46%", maxWidth: "49%" },
	cardText: { flex: 1 },
	cardFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: Spacing.sm },
});
