// Alta de un trabajador: nombre y permisos, y el QR o código con el que entra sin crear cuenta. Quien ya tiene una
// cuenta de Coco puede seguir agregándose con su propio código.
import { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusinessStaff } from "@coco/shared/hooks/supabase/useBusinessStaff";
import { useDialog, useSupabaseContext, useToast } from "@coco/shared/providers";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { InputField, PrimaryButton, ScreenHeader, SecondaryButton } from "@coco/shared/components";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { StickyFooter } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { InviteCode, type Invite } from "../components/InviteCode";
import { PermissionFields, type Permissions } from "../components/PermissionFields";

const CODE_LENGTH = 8;

// El código de una cuenta existente viaja como 8 caracteres hexadecimales; se muestra como XXXX-XXXX.
const formatCode = (raw: string) => {
	const clean = raw.replace(/[^0-9a-fA-F]/g, "").toUpperCase().slice(0, CODE_LENGTH);
	return clean.length > 4 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
};

export const StaffAddScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const supabase = useSupabaseContext();
	const business = useAppStore((s) => s.activeBusiness);
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const keys = useFormKeys();
	const validation = useFormErrors();
	const { inviteByCode } = useBusinessStaff();
	const [withAccount, setWithAccount] = useState(false);
	const [name, setName] = useState("");
	const [perms, setPerms] = useState<Permissions>({});
	const [code, setCode] = useState("");
	const [invite, setInvite] = useState<Invite | null>(null);
	const [sending, setSending] = useState(false);
	const { errorOf, validate } = validation.check(
		withAccount
			? { code: code.replace("-", "").length !== CODE_LENGTH && "El código tiene 8 caracteres" }
			: { name: name.trim().length < 2 && "Escribe su nombre" },
	);

	const create = async () => {
		if (!business || !validate()) return;
		setSending(true);
		const { data, error } = await supabase.rpc("staff_invite_create", { p_business: business.id, p_name: name.trim(), p_permissions: perms });
		setSending(false);
		if (error) return validation.notice.show("error", friendlyMessage(error.message, "No se pudo crear el código. Inténtalo de nuevo."));
		setInvite(data as unknown as Invite);
	};

	const addAccount = async () => {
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

	const header = (title: string, back: () => void) => (
		<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
			<ScreenHeader step title={title} onBack={back} fontSizeTitle={FontSize.xl} />
		</View>
	);
	if (invite) {
		return (
			<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
				{header(`Enlazar a ${name.trim()}`, () => setInvite(null))}
				<InviteCode
					key={invite.code}
					invite={invite}
					onRedeemed={() => {
						showToast(`${name.trim()} ya puede trabajar`);
						navigation.goBack();
					}}
					onDone={() => navigation.goBack()}
					onRenew={create}
					renewing={sending}
					notice={validation.notice}
				/>
			</View>
		);
	}

	return (
		<SoftKeyboardAvoidingView style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			{header(withAccount ? "Agregar por su cuenta" : "Nuevo trabajador", () => (withAccount ? setWithAccount(false) : navigation.goBack()))}
			<FormScrollView ref={validation.scrollRef as any} contentContainerStyle={styles.content}>
				{withAccount ? (
					<>
						<Text style={{ color: colors.textSecondaryLight }}>
							Tu trabajador genera un código en la app de negocios, en Perfil → Trabajar en un negocio. Escríbelo aquí
							para enviarle la invitación; hasta que la acepte no tendrá acceso.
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
					</>
				) : (
					<>
						<Text style={{ color: colors.textSecondaryLight }}>
							No necesita cuenta ni correo: entra con el código que vas a crear.
						</Text>
						<InputField label="Nombre" showLabel placeholder="Ej. Lupita" value={name} onChangeText={setName} maxLength={60} error={errorOf("name")} {...keys.last(0)} />
						<PermissionFields value={perms} onChange={setPerms} />
						<TouchableOpacity onPress={() => setWithAccount(true)} accessibilityRole="button" style={styles.other}>
							<Text style={{ color: colors.businessBg, fontWeight: FontWeight.semibold }}>Ya tiene cuenta de Coco</Text>
						</TouchableOpacity>
					</>
				)}
			</FormScrollView>
			<StickyFooter notice={validation.notice} bar>
				{withAccount ? (
					<PrimaryButton title="Enviar invitación" onPress={addAccount} loading={sending} />
				) : (
					<View style={styles.buttons}>
						<SecondaryButton title="Cancelar" onPress={() => navigation.goBack()} style={styles.half} />
						<View style={styles.half}>
							<PrimaryButton title="Crear QR" onPress={create} loading={sending} />
						</View>
					</View>
				)}
			</StickyFooter>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: Spacing.lg, gap: Spacing.md },
	other: { alignSelf: "center", padding: Spacing.sm },
	buttons: { flexDirection: "row", gap: Spacing.sm },
	half: { flex: 1 },
});
