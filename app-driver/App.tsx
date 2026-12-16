import { useBooting } from "@coco/shared/hooks/useBootPending";
import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Colors } from "@coco/shared/config/theme";
import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
import { MainNavigator } from "@/navigation/MainNavigator";
import { AuthStack } from "@/navigation/AuthStack";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StatusBar } from "expo-status-bar";
import { supabase } from "@/infrastructure/supabase/config";
import { ContextMenuProvider, DialogProvider } from "@coco/shared/providers";
import { AddressLocatorContext } from "@coco/shared/hooks/useAddressLocator";
import { useExpoAddressLocator } from "@coco/shared/hooks/useExpoAddressLocator";
import { SupabaseProvider } from "@coco/shared/providers/SupabaseContext";
import { useAppFonts, useLoaderGate, useSessionBootstrap } from "@coco/shared/hooks";
import { CocoLoader, CocoSplash, SessionRetryScreen } from "@coco/shared/components";


function AppContent() {
	const { user, themeMode, isLoadingAuth, sessionLoadFailed } = useAppStore();
	const { isDark } = useTheme();
	const [isRegistering, setIsRegistering] = useState(false);
	const [splashDone, setSplashDone] = useState(false);
	const fontsReady = useAppFonts();
	const addressLocator = useExpoAddressLocator();

	const currentColors = Colors[themeMode];
	const headerBgColor = currentColors.surfaceLight;

	const CocoAppTheme = {
		...DefaultTheme,
		colors: {
			...DefaultTheme.colors,
			background: currentColors.backgroundLight,
			primary: currentColors.driverBg,
			card: headerBgColor,
			text: currentColors.textPrimaryLight,
		},
	};

	const { retrySession } = useSessionBootstrap(supabase, { role: "driver", loadBusiness: false });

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
				color={currentColors.driverBg}
				glyph="driver"
				label="Repartidores"
				onFinish={() => setSplashDone(true)}
			/>
		);
	}

	// Un solo loader durante toda la espera (sesión y carga de la primera pantalla): siempre es el mismo elemento, en la
	// misma posición, así que no se desmonta ni se reinicia al pasar de una fase a otra (eso producía un microcorte).
	const loader = <CocoLoader overlay root glyph="driver" visible={holdLoader} color={currentColors.driverBg} />;

	// Cargas posteriores (p. ej. al iniciar sesión): solo el loader.
	if (isLoadingAuth) return <>{null}{loader}</>;

	// Sesión guardada pero sin poder cargar la cuenta (sin red): reintentar en vez del formulario de acceso.
	if (sessionLoadFailed && !user) {
		return <>{<SessionRetryScreen color={currentColors.driverBg} onRetry={retrySession} />}{loader}</>;
	}

	return (
		<>
			<SafeAreaProvider>
				<SafeAreaView
					style={[styles.container, { backgroundColor: headerBgColor }]}
					edges={["top"]}
				>
					<StatusBar style={isDark ? "light" : "dark"} animated={true} />
					<ContextMenuProvider>
						<DialogProvider>
							<AddressLocatorContext.Provider value={addressLocator}>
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
							</AddressLocatorContext.Provider>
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
	loadingContainer: {
		flex: 1,
		justifyContent: "center",
		alignItems: "center",
	},
});
