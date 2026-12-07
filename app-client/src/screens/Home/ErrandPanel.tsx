import {
	StyleSheet,
	TouchableOpacity,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { ERRAND_TYPES } from "@/utils/errandUi";
import { formatMoney } from "@/utils/orderUi";

/** Pestaña "Mandados": en vez de negocios, los tipos de mandado que puede pedir. */
export const ErrandPanel = () => {
	const { colors } = useTheme();
	const navigation = useNavigation<any>();
	const settings = usePlatformSettings("errand_min_fee_");

	return (
		<View style={{ gap: Spacing.sm }}>
			<Text style={{ color: colors.textSecondaryLight }}>
				Pide que un repartidor haga un encargo por ti: recoger, comprar, hacer fila o llevar algo. Pagas en efectivo al recibir.
			</Text>
			{ERRAND_TYPES.map((t) => {
				const min = settings?.[`errand_min_fee_${t.id}`];
				return (
					<TouchableOpacity
						key={t.id}
						style={[styles.tile, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
						onPress={() => navigation.navigate("Errand", { type: t.id })}
						activeOpacity={0.8}
					>
						<View style={[styles.icon, { backgroundColor: colors.clientLight }]}>
							<Ionicons name={t.icon} size={24} color={colors.clientBg} />
						</View>
						<View style={{ flex: 1 }}>
							<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{t.label}</Text>
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{t.description}</Text>
						</View>
						{min != null && (
							<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>Desde {formatMoney(min)}</Text>
						)}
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
});
