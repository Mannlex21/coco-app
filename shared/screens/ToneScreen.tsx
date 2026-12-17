import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer } from "expo-audio";
import { MenuCard, MenuRow } from "@coco/shared/components/MenuKit";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { setPushTone } from "@coco/shared/hooks/usePushNotifications";
import { getTone, TONES, type ToneRole } from "@coco/shared/hooks/useTones";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

/** Elige el tono de los avisos de pedidos (negocio) u ofertas (repartidor) en este teléfono. */
export const ToneScreen = ({ navigation, role, sounds }: { navigation: any; role: ToneRole; sounds: Record<string, number> }) => {
	const player = useAudioPlayer();
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const [selected, setSelected] = useState<string | null>(null);

	useEffect(() => {
		getTone(role).then(setSelected);
	}, [role]);

	// Reproduce el archivo directo (volumen multimedia), sin pasar por las notificaciones.
	const preview = (id: string) => {
		player.replace(sounds[id]);
		player.play();
	};

	const choose = async (id: string) => {
		const previous = selected;
		setSelected(id);
		try {
			await setPushTone(supabase, role, id);
		} catch {
			setSelected(previous);
			showDialog({ title: "No se pudo guardar", message: "Revisa tu conexión e inténtalo de nuevo.", intent: "error" });
		}
	};

	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader title="Tono de avisos" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={styles.body}>
				<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
					{role === "driver" ? "Suena cuando llega una oferta." : "Suena cuando llega un pedido o aviso de tu negocio."} Se guarda
					en este teléfono.
				</Text>
				<MenuCard>
					{TONES[role].map((tone, i) => (
						<MenuRow
							key={tone.id}
							title={tone.label}
							last={i === TONES[role].length - 1}
							leading={
								<Ionicons
									name={selected === tone.id ? "radio-button-on" : "radio-button-off"}
									size={22}
									color={selected === tone.id ? colors.success : colors.textSecondaryLight}
								/>
							}
							onPress={() => choose(tone.id)}
							right={
								<TouchableOpacity
									accessibilityRole="button"
									accessibilityLabel={`Escuchar ${tone.label}`}
									hitSlop={12}
									onPress={() => preview(tone.id)}
								>
									<Ionicons name="volume-high-outline" size={24} color={colors.textPrimaryLight} />
								</TouchableOpacity>
							}
						/>
					))}
				</MenuCard>
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	body: { padding: Spacing.md, gap: Spacing.md },
	intro: { fontSize: FontSize.sm },
});
