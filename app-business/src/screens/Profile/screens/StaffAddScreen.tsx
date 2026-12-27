import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useState } from "react";
import { View, StyleSheet, ScrollView } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusinessStaff } from "@coco/shared/hooks/supabase/useBusinessStaff";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { InputField, PrimaryButton, ScreenHeader } from "@coco/shared/components";

const CODE_LENGTH = 8;

// El código viaja como 8 caracteres hexadecimales; se muestra como XXXX-XXXX.
const formatCode = (raw: string) => {
	const clean = raw.replace(/[^0-9a-fA-F]/g, "").toUpperCase().slice(0, CODE_LENGTH);
	return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

export const StaffAddScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const keys = useFormKeys();
	const validation = useFormErrors();
	const { inviteByCode } = useBusinessStaff();
	const [code, setCode] = useState("");
	const [sending, setSending] = useState(false);
	const isComplete = code.replace("-", "").length === CODE_LENGTH;
	const { errorOf, validate } = validation.check({ code: !isComplete && "El código tiene 8 caracteres" });

	const handleSend = async () => {
		if (!validate()) return;
		setSending(true);
		try {
			await inviteByCode(code);
			navigation.goBack();
			showDialog({
				title: "Invitación enviada",
				message: "Tu trabajador debe aceptarla en su app. Cuando lo haga, elige qué puede hacer.",
				intent: "success",
			});
		} catch (err: any) {
			validation.notice.show("error", err?.message || "No se pudo agregar. Inténtalo de nuevo.");
		} finally {
			setSending(false);
		}
	};

	return (
		<SoftKeyboardAvoidingView style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
				<ScreenHeader step title="Agregar trabajador" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			</View>
			<ScrollView
				contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}
				keyboardShouldPersistTaps="handled"
			>
				<Text style={{ color: colors.textSecondaryLight }}>
					Tu trabajador debe tener una cuenta en la app de negocios y generar un código en Perfil → Trabajar en un
					negocio. Escríbelo aquí para enviarle la invitación; hasta que la acepte no tendrá acceso.
				</Text>
				<InputField
					label="Código del trabajador"
					value={code}
					onChangeText={(text) => setCode(formatCode(text))}
					placeholder="A1B2-C3D4"
					autoCapitalize="characters"
					autoCorrect={false}
					maxLength={9}
					error={errorOf("code")}
					{...keys.last(0)}
				/>
			</ScrollView>
			<StickyFooter notice={validation.notice} bar>
				<PrimaryButton title="Enviar invitación" onPress={handleSend} loading={sending} />
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, gap: Spacing.md },
});
