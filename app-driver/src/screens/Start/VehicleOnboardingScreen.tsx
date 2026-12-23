import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { useState } from "react";
import { StyleSheet, TouchableOpacity } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PrimaryButton } from "@coco/shared/components";
import type { VehicleForm } from "@/hooks/useVehicles";
import {
	EMPTY_VEHICLE,
	VehicleFormFields,
} from "@/components/VehicleFormFields";

interface Props {
	save: (id: string | null, form: VehicleForm) => Promise<void>;
	onSkip: () => void;
}

/**
 * Primer paso del repartidor: registrar con qué vehículo trabaja. Decide qué pedidos se le ofrecen
 * (fletes y mudanzas piden camioneta o más grande). Se puede omitir y hacer después en Perfil.
 */
export const VehicleOnboardingScreen = ({ save, onSkip }: Props) => {
	const { colors } = useTheme();
	const insets = useSafeAreaInsets();
	const [form, setForm] = useState<VehicleForm>(EMPTY_VEHICLE);
	const [busy, setBusy] = useState(false);
	const notice = useNotice();

	const handleSave = async () => {
		setBusy(true);
		try {
			await save(null, form);
		} catch (error: any) {
			notice.show("error", error?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
			setBusy(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<FormScrollView
				contentContainerStyle={[
					styles.content,
					{
						paddingTop: insets.top + Spacing.lg,
						paddingBottom: insets.bottom + Spacing.xl,
					},
				]}
			>
				<Text
					style={[styles.title, { color: colors.textPrimaryLight }]}
				>
					¿Con qué vehículo trabajas?
				</Text>
				<Text style={{ color: colors.textSecondaryLight }}>
					Según tu vehículo te ofrecemos pedidos, mandados y fletes.
					Puedes registrar más después y cambiar el que usas en Perfil
					→ Mis vehículos.
				</Text>
				<VehicleFormFields form={form} setForm={setForm} busy={busy} />
				<BottomNotice notice={notice} />
				<PrimaryButton
					title="Guardar y continuar"
					loading={busy}
					onPress={handleSave}
				/>
				<TouchableOpacity
					onPress={onSkip}
					disabled={busy}
					style={styles.skip}
				>
					<Text
						style={{
							color: colors.textSecondaryLight,
							fontWeight: FontWeight.semibold,
						}}
					>
						Lo haré después
					</Text>
				</TouchableOpacity>
			</FormScrollView>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: { paddingHorizontal: Spacing.md, gap: Spacing.md },
	title: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	skip: { alignItems: "center", padding: Spacing.sm },
});
