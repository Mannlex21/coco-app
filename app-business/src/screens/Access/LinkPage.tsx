// `coco.mannlex21.dev/store/business/link`: la única dirección para la cocina y los meseros en cualquier navegador.
import { useEffect, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CocoWordmark } from "@coco/shared/components/CocoWordmark";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAppFonts } from "@coco/shared/hooks";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { hasStaffSession, keepStaffInTab } from "@coco/shared/native/secureStore";
import { SupabaseProvider } from "@coco/shared/providers/SupabaseContext";
import { supabase } from "@/infrastructure/supabase/config";
import { KitchenScreen } from "@/screens/Kitchen/KitchenScreen";
import { isKitchenOpen, setKitchenOpen } from "@/screens/Kitchen/pairing";
import { EmployeeAccess } from "./EmployeeAccess";

const path = Platform.OS === "web" ? window.location.pathname.replace(/\/+$/, "") : "";
export const isLinkUrl = path.endsWith("/link");

const home = () => window.location.replace(path.slice(0, -"/link".length) + "/");
const asStaff = () => {
	keepStaffInTab();
	home();
};

export const LinkPage = () => {
	const fontsReady = useAppFonts();
	const { colors } = useTheme();
	const [code] = useState(() => new URLSearchParams(window.location.search).get("c"));
	// null = leyendo si este navegador ya es una pantalla de cocina.
	const [kitchen, setKitchen] = useState<boolean | null>(null);

	useEffect(() => {
		document.title = "Coco · Enlazar";
		// Sin sesión nadie fija la app: de aquí salen el color y el ícono de negocios.
		useAppStore.getState().setAppRole("business");
		isKitchenOpen().then((open) => setKitchen(open && !code));
	}, [code]);

	const toKitchen = (open: boolean) => {
		void setKitchenOpen(open);
		setKitchen(open);
		// La cocina abierta desde el acceso regresa al acceso.
		if (!open && new URLSearchParams(window.location.search).has("acceso")) home();
	};

	if (!fontsReady || kitchen === null) return null;
	return (
		<SafeAreaProvider>
			{kitchen ? (
				<KitchenScreen onExit={() => toKitchen(false)} />
			) : (
				<SupabaseProvider supabaseClient={supabase}>
					<ScrollView style={{ backgroundColor: colors.backgroundLight }} contentContainerStyle={styles.page}>
						<CocoWordmark color={colors.businessBg} label="Negocios" />
						<View style={styles.box}>
							<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Soy colaborador</Text>
							{hasStaffSession() && <SecondaryButton title="Seguir como colaborador" onPress={asStaff} />}
								<EmployeeAccess initialCode={code} onDone={asStaff} />
						</View>
						<View style={[styles.box, styles.divider, { borderColor: colors.borderLight }]}>
							<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Pantalla de cocina</Text>
							<SecondaryButton title="Usar como cocina" onPress={() => toKitchen(true)} />
						</View>
					</ScrollView>
				</SupabaseProvider>
			)}
		</SafeAreaProvider>
	);
};

const styles = StyleSheet.create({
	page: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: Spacing.lg, padding: Spacing.lg },
	box: { width: "100%", maxWidth: 420, gap: Spacing.sm },
	divider: { borderTopWidth: 1, paddingTop: Spacing.lg },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold, textAlign: "center" },
});
