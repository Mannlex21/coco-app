import { useEffect, useState } from "react";
import { AppState, Linking, StyleSheet, TouchableOpacity, Platform } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { usePlatformSettings } from "@coco/shared/hooks/supabase/usePlatformSettings";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useImmersive } from "@coco/shared/hooks/useImmersive";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { isSharingLocation, useDriverStore } from "@/hooks/useDriverStore";
import { locationProblem } from "@/services/locationTask";

/** Franja mientras lleva un pedido y el cliente no puede verlo (GPS apagado o sin permiso). Tocarla lo activa. */
export const LocationOffBanner = () => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	// Con el mapa al frente nadie deja libre la barra de estado.
	const immersive = useImmersive((s) => s.on);
	const onTheWay = useDriverStore((s) => s.orders.some(isSharingLocation));
	const active = usePlatformSettings("map_")?.map_enabled === 1 && onTheWay;
	const [off, setOff] = useState(false);

	useEffect(() => {
		if (!active) return;
		const check = () =>
			void locationProblem(false)
				.then((problem) => setOff(!!problem))
				.catch(() => null);
		check();
		// Apagar el GPS desde los ajustes rápidos no avisa a la app: se revisa cada tanto.
		const timer = setInterval(check, 10_000);
		const sub = AppState.addEventListener("change", check);
		return () => {
			clearInterval(timer);
			sub.remove();
		};
	}, [active]);

	if (!active || !off) return null;

	const fix = async () => {
		const problem = await locationProblem(true).catch(() => "error");
		setOff(!!problem);
		// Permiso negado para siempre: solo se cambia en los ajustes.
		if (problem && Platform.OS !== "web") await Linking.openSettings();
	};

	return (
		<TouchableOpacity onPress={() => void fix()} accessibilityRole="alert" style={[styles.banner, { backgroundColor: colors.error }, immersive && { paddingTop: insets.top + Spacing.sm }]}>
			<Text style={[styles.text, { color: colors.textOnPrimary }]}>
				Tu ubicación está apagada y el cliente no puede verte. Toca para activarla.
			</Text>
		</TouchableOpacity>
	);
};

const styles = StyleSheet.create({
	banner: { paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md },
	text: { textAlign: "center", fontSize: FontSize.sm, fontWeight: FontWeight.semibold },
});
