import { useBooting } from "@coco/shared/hooks/useBootPending";
import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Colors } from "@coco/shared/config/theme";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { BiometricGate } from "@coco/shared/components/BiometricGate";
import { MainNavigator } from "@/navigation/MainNavigator";
import { AuthStack } from "@/navigation/AuthStack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StatusBar } from "expo-status-bar";
import { supabase } from "@/infrastructure/supabase/config";
import { ContextMenuProvider, DialogProvider } from "@coco/shared/providers";
import { SupabaseProvider } from "@coco/shared/providers/SupabaseContext";
import { useAppFonts, useLoaderGate, useSessionBootstrap } from "@coco/shared/hooks";
import { CocoLoader, CocoSplash, SessionRetryScreen } from "@coco/shared/components";


function AppContent() {
	const { user, themeMode, isLoadingAuth, sessionLoadFailed } = useAppStore();
	const { isDark } = useTheme();
	const [splashDone, setSplashDone] = useState(false);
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
	const holdLoader = useLoaderGate(isLoadingAuth || booting);

	if (!fontsReady) return null;

	if (!splashDone) {
		return (
			<CocoSplash
				color={currentColors.adminBg}
				glyph="admin"
				label="Admin"
				onFinish={() => setSplashDone(true)}
			/>
		);
	}

	// Un solo loader durante toda la espera (sesión y carga de la primera pantalla): siempre es el mismo elemento, en la
	// misma posición, así que no se desmonta ni se reinicia al pasar de una fase a otra (eso producía un microcorte).
	const loader = <CocoLoader overlay root glyph="admin" visible={holdLoader} color={currentColors.adminBg} />;

	// Cargas posteriores (p. ej. al iniciar sesión): solo el loader.
	if (isLoadingAuth) return <>{null}{loader}</>;

	// Sesión guardada pero sin poder cargar la cuenta (sin red): reintentar en vez del formulario de acceso.
	if (sessionLoadFailed && !user) {
		return <>{<SessionRetryScreen color={currentColors.adminBg} onRetry={retrySession} />}{loader}</>;
	}

	return (
		<>
			<SafeAreaProvider>
				<SafeAreaView
					style={[styles.container, { backgroundColor: currentColors.surfaceLight }]}
					edges={["top"]}
				>
					<StatusBar style={isDark ? "light" : "dark"} animated={true} />
					<ContextMenuProvider>
						<DialogProvider>
							<NavigationContainer theme={CocoAppTheme}>
								{user ? (
								<BiometricGate>
									<MainNavigator />
								</BiometricGate>
							) : (
								<AuthStack />
							)}
							</NavigationContainer>
						</DialogProvider>
					</ContextMenuProvider>
				</SafeAreaView>
			</SafeAreaProvider>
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
