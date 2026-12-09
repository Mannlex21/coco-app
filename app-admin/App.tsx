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
import { SupabaseProvider } from "@coco/shared/providers/SupabaseContext";
import { useAppFonts, useMinimumDuration, useSessionBootstrap } from "@coco/shared/hooks";
import { CocoLoader, CocoSplash, SessionRetryScreen } from "@coco/shared/components";

// Un ciclo del loader, igual que en las otras apps.
const LOADER_MIN_MS = 3600;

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

	const showLoader = useMinimumDuration(isLoadingAuth, LOADER_MIN_MS);

	if (!fontsReady) return null;

	if (!splashDone) {
		return (
			<CocoSplash
				color={currentColors.adminBg}
				label="Admin"
				onFinish={() => setSplashDone(true)}
			/>
		);
	}

	if (showLoader) {
		return <CocoLoader color={currentColors.adminBg} />;
	}

	// Sesión guardada pero sin poder cargar la cuenta (sin red): reintentar en vez del formulario de acceso.
	if (sessionLoadFailed && !user) {
		return <SessionRetryScreen color={currentColors.adminBg} onRetry={retrySession} />;
	}

	return (
		<SafeAreaProvider>
			<SafeAreaView
				style={[styles.container, { backgroundColor: currentColors.surfaceLight }]}
				edges={["top"]}
			>
				<StatusBar style={isDark ? "light" : "dark"} animated={true} />
				<ContextMenuProvider>
					<DialogProvider>
						<NavigationContainer theme={CocoAppTheme}>
							{user ? <MainNavigator /> : <AuthStack />}
						</NavigationContainer>
					</DialogProvider>
				</ContextMenuProvider>
			</SafeAreaView>
		</SafeAreaProvider>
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
