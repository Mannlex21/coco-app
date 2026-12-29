import { useBooting } from "@coco/shared/hooks/useBootPending";
import React from "react";
import { StyleSheet } from "react-native";
import { Colors } from "@coco/shared/config/theme";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { BiometricGate } from "@coco/shared/components/BiometricGate";
import { MainNavigator, WEB_ROUTES } from "@/navigation/MainNavigator";
import { webLinking } from "@coco/shared/navigation/webLinking";
import { AuthStack } from "@/navigation/AuthStack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { BottomInset } from "@coco/shared/components/BottomInset";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StatusBar } from "expo-status-bar";
import { KeyboardRoot } from "@coco/shared/components/KeyboardRoot";
import { supabase } from "@/infrastructure/supabase/config";
import { ContextMenuProvider, DialogProvider, ToastProvider } from "@coco/shared/providers";
import { SupabaseProvider } from "@coco/shared/providers/SupabaseContext";
import { useAppFonts, useBootSplash, useLoaderGate, useSessionBootstrap } from "@coco/shared/hooks";
import { CocoLoader, CocoSplash, SessionRetryScreen } from "@coco/shared/components";


const LINKING = webLinking(WEB_ROUTES);

function AppContent() {
	const { user, themeMode, isLoadingAuth, sessionLoadFailed } = useAppStore();
	const { isDark } = useTheme();
	const fontsReady = useAppFonts();

	const currentColors = Colors[themeMode];

	const CocoAppTheme = {
		...DefaultTheme,
		colors: {
			...DefaultTheme.colors,
			background: currentColors.backgroundLight,
			primary: currentColors.adminBg,
			card: currentColors.surfaceLight,
			text: currentColors.textPrimaryLight,
		},
	};

	// La app de administración no tiene negocio activo que cargar.
	const { retrySession } = useSessionBootstrap(supabase, { role: "admin", loadBusiness: false });

	// La espera de la sesión se muestra con el loader de Coco y, al terminar, el velo sigue sobre la app (que ya carga
	// por debajo) hasta cerrar la vuelta de la animación: dura lo que tarde todo, mínimo una vuelta, sin máximo.
	// También espera a la primera pantalla (useBootPending).
	const booting = useBooting();
	// El splash sale hacia el acceso o hacia este loader según haya sesión guardada.
	const splash = useBootSplash(supabase, isLoadingAuth);
	const holdLoader = useLoaderGate(isLoadingAuth || booting || (splash.active && splash.target === "loader"));

	if (!fontsReady) return null;

	// Un solo loader durante toda la espera (sesión y carga de la primera pantalla): siempre es el mismo elemento, en la
	// misma posición, así que no se desmonta ni se reinicia al pasar de una fase a otra (eso producía un microcorte).
	const loader = <CocoLoader overlay root glyph="admin" visible={!splash.active && holdLoader} color={currentColors.adminBg} />;

	// Bajo el splash solo se dibuja el acceso (para que "coco" suba hasta su logo). Con sesión, la app se monta al
	// terminar el splash; en cargas posteriores (p. ej. al iniciar sesión) solo queda el loader.
	const showContent =
		!splash.active || splash.fromLogin ? !isLoadingAuth || (splash.fromLogin && !user) : splash.target === "login";
	let content: React.ReactNode = null;
	// Sesión guardada pero sin poder cargar la cuenta (sin red): reintentar en vez del formulario de acceso.
	if (showContent && sessionLoadFailed && !user) {
		content = <SessionRetryScreen color={currentColors.adminBg} onRetry={retrySession} />;
	} else if (showContent) {
		content = (
			<SafeAreaProvider>
				<SafeAreaView
					style={[styles.container, { backgroundColor: currentColors.surfaceLight }]}
					edges={["top"]}
				>
					<BottomInset>
						<StatusBar style={isDark ? "light" : "dark"} animated={true} />
						<ContextMenuProvider>
							<DialogProvider>
								<ToastProvider>
									<KeyboardRoot>
										<NavigationContainer documentTitle={{ enabled: false }} theme={CocoAppTheme} linking={LINKING}>
											{user ? (
											<BiometricGate>
												<MainNavigator />
											</BiometricGate>
										) : (
											<AuthStack />
										)}
										</NavigationContainer>
									</KeyboardRoot>
								</ToastProvider>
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
					color={currentColors.adminBg}
					glyph="admin"
					label="Administración"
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
});
