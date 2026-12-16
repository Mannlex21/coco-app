import { useBooting } from "@coco/shared/hooks/useBootPending";
import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Colors } from "@coco/shared/config/theme";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { MainNavigator } from "@/navigation/MainNavigator";
import { AuthStack } from "@/navigation/AuthStack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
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
	const [isRegistering, setIsRegistering] = useState(false);
	const [splashDone, setSplashDone] = useState(false);
	const fontsReady = useAppFonts();

	const currentColors = Colors[themeMode];
	const headerBgColor = currentColors.surfaceLight;

	const CocoAppTheme = {
		...DefaultTheme,
		colors: {
			...DefaultTheme.colors,
			background: currentColors.backgroundLight,
			primary: currentColors.businessBg,
			card: headerBgColor,
			text: currentColors.textPrimaryLight,
		},
	};

	const { retrySession } = useSessionBootstrap(supabase, { role: "business" });

	// La espera de la sesión se muestra con el loader de Coco y, al terminar, el velo sigue sobre la app (que ya carga
	// por debajo) hasta cerrar la vuelta de la animación: dura lo que tarde todo, mínimo una vuelta, sin máximo.
	// También espera a la primera pantalla (useBootPending).
	const booting = useBooting();
	const holdLoader = useLoaderGate(isLoadingAuth || booting);

	// La tipografía (Inter) carga antes de dibujar cualquier texto.
	if (!fontsReady) return null;

	// Splash de arranque: una sola vez por apertura de la app.
	if (!splashDone) {
		return (
			<CocoSplash
				color={currentColors.businessBg}
				glyph="business"
				label="Negocios"
				onFinish={() => setSplashDone(true)}
			/>
		);
	}

	// Un solo loader durante toda la espera (sesión y carga de la primera pantalla): siempre es el mismo elemento, en la
	// misma posición, así que no se desmonta ni se reinicia al pasar de una fase a otra (eso producía un microcorte).
	const loader = <CocoLoader overlay root glyph="business" visible={holdLoader} color={currentColors.businessBg} />;

	// Cargas posteriores (p. ej. al iniciar sesión): solo el loader.
	if (isLoadingAuth) return <>{null}{loader}</>;

	// Sesión guardada pero sin poder cargar la cuenta (sin red): reintentar en vez del formulario de acceso.
	if (sessionLoadFailed && !user) {
		return <>{<SessionRetryScreen color={currentColors.businessBg} onRetry={retrySession} />}{loader}</>;
	}

	return (
		<>
			<GestureHandlerRootView style={styles.container}>
			<SafeAreaProvider>
				<SafeAreaView
					style={[styles.container, { backgroundColor: headerBgColor }]}
					edges={["top"]}
				>
					<StatusBar style={isDark ? "light" : "dark"} animated={true} />
					<ContextMenuProvider>
						<DialogProvider>
							<NavigationContainer theme={CocoAppTheme}>
								{user ? (
									<MainNavigator />
								) : (
									<AuthStack
										isRegistering={isRegistering}
										setIsRegistering={setIsRegistering}
									/>
								)}
							</NavigationContainer>
						</DialogProvider>
					</ContextMenuProvider>
				</SafeAreaView>
			</SafeAreaProvider>
			</GestureHandlerRootView>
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
	loadingContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
});
