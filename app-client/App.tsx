import { useBooting } from "@coco/shared/hooks/useBootPending";
import React from "react";
import { Platform, StyleSheet } from "react-native";
import { Colors } from "@coco/shared/config/theme";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { MainNavigator, WEB_ROUTES } from "@/navigation/MainNavigator";
import { webPaths } from "@coco/shared/navigation/webLinking";
import { AuthStack } from "@/navigation/AuthStack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { BottomInset } from "@coco/shared/components/BottomInset";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useImmersive } from "@coco/shared/hooks/useImmersive";
import { StatusBar } from "expo-status-bar";
import { KeyboardRoot } from "@coco/shared/components/KeyboardRoot";
import { UpdateGate } from "@coco/shared/components/UpdateGate";
import { recordErrors } from "@coco/shared/utils/lastError";
import { supabase } from "@/infrastructure/supabase/config";
import { isTableUrl, TablePage } from "@/screens/Table/TablePage";
import { ContextMenuProvider, DialogProvider } from "@coco/shared/providers";
import { SupabaseProvider } from "@coco/shared/providers/SupabaseContext";
import { AddressLocatorContext } from "@coco/shared/hooks/useAddressLocator";
import { useExpoAddressLocator } from "@coco/shared/hooks/useExpoAddressLocator";
import { AddressMapContext } from "@coco/shared/hooks/useAddressMap";
import { PinField } from "@coco/shared/components/LocationPinPicker";
import { useAppFonts, useBootSplash, useLoaderGate, useSessionBootstrap } from "@coco/shared/hooks";
import { CocoLoader, CocoSplash, SessionRetryScreen } from "@coco/shared/components";

recordErrors();

// Enlaces compartidos (ver src/utils/share.ts): abren la tienda o el producto. Sin sesión no hay MainNavigator
// y el enlace se ignora.
const LINKING = {
	prefixes: ["coco-client://"],
	...(Platform.OS === "web"
		? webPaths(WEB_ROUTES)
		: { config: { screens: { BusinessDetail: "business/:businessId", ProductDetail: "product/:businessId/:productId" } } }),
};

function AppContent() {
	const { user, themeMode, isLoadingAuth, sessionLoadFailed } = useAppStore();
	const { isDark } = useTheme();
	const immersive = useImmersive((s) => s.on);
	const fontsReady = useAppFonts();
	const addressLocator = useExpoAddressLocator();

	const currentColors = Colors[themeMode];
	const headerBgColor = currentColors.surfaceLight;

	const CocoAppTheme = {
		...DefaultTheme,
		colors: {
			...DefaultTheme.colors,
			background: currentColors.backgroundLight,
			primary: currentColors.clientBg,
			card: headerBgColor,
			text: currentColors.textPrimaryLight,
		},
	};

	const { retrySession } = useSessionBootstrap(supabase, { role: "client", loadBusiness: false });

	// La espera de la sesión se muestra con el loader de Coco y, al terminar, el velo sigue sobre la app (que ya carga
	// por debajo) hasta cerrar la vuelta de la animación: dura lo que tarde todo, mínimo una vuelta, sin máximo.
	// También espera a la primera pantalla (useBootPending).
	const booting = useBooting();
	// El splash sale hacia el acceso o hacia este loader según haya sesión guardada.
	const splash = useBootSplash(supabase, isLoadingAuth);
	const holdLoader = useLoaderGate(isLoadingAuth || booting || (splash.active && splash.target === "loader"));

	// La tipografía (Inter) carga antes de dibujar cualquier texto.
	if (!fontsReady) return null;

	// Un solo loader durante toda la espera (sesión y carga de la primera pantalla): siempre es el mismo elemento, en la
	// misma posición, así que no se desmonta ni se reinicia al pasar de una fase a otra (eso producía un microcorte).
	const loader = <CocoLoader overlay root glyph="client" visible={!splash.active && holdLoader} color={currentColors.clientBg} />;

	// Bajo el splash solo se dibuja el acceso (para que "coco" suba hasta su logo). Con sesión, la app se monta al
	// terminar el splash; en cargas posteriores (p. ej. al iniciar sesión) solo queda el loader.
	const showContent =
		!splash.active || splash.fromLogin ? !isLoadingAuth || (splash.fromLogin && !user) : splash.target === "login";
	let content: React.ReactNode = null;
	// Sesión guardada pero sin poder cargar la cuenta (sin red): reintentar en vez del formulario de acceso.
	if (showContent && sessionLoadFailed && !user) {
		content = <SessionRetryScreen color={currentColors.clientBg} onRetry={retrySession} />;
	} else if (showContent) {
		content = (
			<SafeAreaProvider>
				<SafeAreaView
					style={[styles.container, { backgroundColor: headerBgColor }]}
					edges={immersive ? [] : ["top"]}
				>
					<BottomInset>
						<StatusBar style={isDark ? "light" : "dark"} animated={true} />
						<ContextMenuProvider>
							<DialogProvider>
								<AddressLocatorContext.Provider value={addressLocator}>
								<AddressMapContext.Provider value={PinField}>
									<KeyboardRoot>
										<NavigationContainer documentTitle={{ enabled: false }} theme={CocoAppTheme} linking={LINKING}>
											{user ? (
												<UpdateGate app="client" color={currentColors.clientBg}>
													<MainNavigator />
												</UpdateGate>
											) : (
												<AuthStack />
											)}
										</NavigationContainer>
									</KeyboardRoot>
								</AddressMapContext.Provider>
								</AddressLocatorContext.Provider>
							</DialogProvider>
						</ContextMenuProvider>
					</BottomInset>
				</SafeAreaView>
			</SafeAreaProvider>
		);
	}

	return (
		<>
			{content}
			{/* Splash: al abrir la app y, en sentido inverso, al iniciar sesión desde el acceso. */}
			{splash.active && (
				<CocoSplash
					color={currentColors.clientBg}
					glyph="client"
					label="Cliente"
					target={splash.target}
					fromLogin={splash.fromLogin}
					onFinish={splash.finish}
				/>
			)}
			{loader}
		</>
	);
}

export default function App() {
	// El QR de una mesa (web) no pasa por sesión ni navegación.
	if (isTableUrl) return <TablePage />;
	return (
		<SupabaseProvider supabaseClient={supabase}>
			<AppContent />
		</SupabaseProvider>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
	},
	loadingContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
});
