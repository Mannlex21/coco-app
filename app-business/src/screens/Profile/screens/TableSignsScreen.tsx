// Carteles de mesa: el QR con el que el cliente ve el menú y pide. Se imprimen uno por hoja.
import { useCallback, useState } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import * as Print from "expo-print";
import { PrimaryButton, ScreenHeader } from "@coco/shared/components";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";
import { call } from "@coco/shared/tables/api";
import { signsHtml, tableUrl } from "@coco/shared/tables/logic";
import { QrCode, qrPath } from "@/components/QrCode";

interface Sign {
	number: number;
	code: string;
}

export const TableSignsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const business = useAppStore((s) => s.activeBusiness);
	const { showDialog } = useDialog();
	const form = useFormErrors();
	const [signs, setSigns] = useState<Sign[] | null>(null);
	const businessId = business?.id;

	const load = useCallback(async () => {
		if (!businessId) return;
		try {
			setSigns(await call<Sign[]>(supabase, "table_codes_list", { p_business: businessId }));
		} catch (e) {
			console.error("Error cargando los carteles:", e);
			form.notice.show("error", "No se pudieron cargar. Inténtalo de nuevo.");
		}
		// El aviso cambia de identidad en cada render; solo se recarga al cambiar de negocio.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [supabase, businessId]);

	useFocusEffect(useCallback(() => void load(), [load]));

	if (!business) return null;

	const print = async () => {
		const html = signsHtml(business.name, (signs ?? []).map((s) => ({ number: s.number, ...qrPath(tableUrl(s.code)) })));
		if (Platform.OS !== "web") {
			// Cerrar el diálogo de impresión sin imprimir rechaza la promesa: no es un error.
			await Print.printAsync({ html }).catch(() => {});
			return;
		}
		const page = window.open("", "_blank");
		if (!page) return form.notice.show("error", "El navegador bloqueó la ventana. Permítela e inténtalo de nuevo.");
		page.document.write(html);
		page.document.close();
		page.focus();
		page.print();
	};

	const renew = (number: number) =>
		showDialog({
			type: "options",
			intent: "error",
			title: `Cambiar el QR de la Mesa ${number}`,
			message: "El cartel impreso deja de funcionar: tendrás que imprimirlo de nuevo.",
			confirmText: "Cambiar",
			cancelText: "Cancelar",
			onConfirm: async () => {
				try {
					await call(supabase, "table_code_renew", { p_business: business.id, p_number: number });
					await load();
				} catch {
					form.notice.show("error", "No se pudo cambiar. Inténtalo de nuevo.");
				}
			},
		});

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader step title="Carteles de mesa" subtitle={business.name} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<FormScrollView contentContainerStyle={styles.content}>
				<Text style={{ color: colors.textSecondaryLight }}>
					Pon cada cartel en su mesa. El cliente escanea, ve el menú y pide; el mesero lo confirma antes de ir a cocina.
				</Text>
				{!signs ? (
					<ActivityIndicator color={colors.businessBg} />
				) : signs.length === 0 ? (
					<Text style={{ color: colors.textSecondaryLight }}>Primero pon cuántas mesas tienes.</Text>
				) : (
					<View style={styles.grid}>
						{signs.map((sign) => (
							<View key={sign.number} style={[styles.card, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
								<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Mesa {sign.number}</Text>
								<QrCode value={tableUrl(sign.code)} size={140} label={`Código QR de la mesa ${sign.number}`} />
								<Pressable onPress={() => renew(sign.number)} hitSlop={12} accessibilityRole="button">
									<Text style={{ color: colors.businessBg, fontWeight: FontWeight.semibold }}>Cambiar QR</Text>
								</Pressable>
							</View>
						))}
					</View>
				)}
			</FormScrollView>
			<StickyFooter notice={form.notice} bar>
				{!!signs?.length && <PrimaryButton title="Imprimir carteles" onPress={print} />}
			</StickyFooter>
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 20 },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.md, justifyContent: "center" },
	card: { alignItems: "center", gap: Spacing.sm, borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
