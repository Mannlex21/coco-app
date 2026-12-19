import { useState } from "react";
import { RefreshControl, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { ScreenHeader } from "@coco/shared/components";
import { BillingPanel } from "@coco/shared/components/BillingPanel";
import { LedgerList } from "@coco/shared/components/LedgerList";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusinessTimezone } from "@/hooks/useBusinessTimezone";

/** Saldo del negocio con Coco: adeudo, pago y movimientos filtrables. */
export const PaymentSettingsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const timezone = useBusinessTimezone();
	const business = useAppStore((s) => s.activeBusiness);
	const fees = usePlatformSettings("fee_");
	// Cada bloque muestra su propia carga, así que el gesto solo pide la recarga.
	const [refreshKey, setRefreshKey] = useState(0);
	const muted = { color: colors.textSecondaryLight, fontSize: FontSize.sm };

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Saldo y movimientos" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<KeyboardAwareScrollView
				refreshControl={
					<RefreshControl
						refreshing={false}
						onRefresh={() => setRefreshKey((n) => n + 1)}
						colors={[colors.businessBg]}
						tintColor={colors.businessBg}
					/>
				}
				contentContainerStyle={{ flexGrow: 1, padding: Spacing.md, gap: Spacing.sm, paddingBottom: 20 }}
			>
				{business && <BillingPanel businessId={business.id} refreshKey={refreshKey} />}
				<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.lg, fontWeight: FontWeight.bold }}>
					Movimientos
				</Text>
				{fees && (
					<Text style={muted}>
						Cuota:{" "}
						{(fees.fee_order_fixed ?? 0) > 0
							? `$${fees.fee_order_fixed.toFixed(2)}`
							: `${fees.fee_order_percent ?? 0}% del subtotal`}{" "}
						por pedido entregado o recogido. En verde (+) lo que Coco te da, en rojo (−) lo que tú le pagas
						y en negro tus cargos.
					</Text>
				)}
				{business && <LedgerList key={business.id} businessId={business.id} timeZone={timezone} refreshKey={refreshKey} />}
			</KeyboardAwareScrollView>
		</View>
	);
};
