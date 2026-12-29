import { FieldError } from "@coco/shared/components/FieldError";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { ActionBar } from "@coco/shared/components/ActionBar";
import { useEffect, useState } from "react";
import { View, StyleSheet, ScrollView } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NOTIFY_TOPICS, type StaffNotifyTopic } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useBusinessStaff } from "@coco/shared/hooks/supabase/useBusinessStaff";
import { useDialog, useSupabaseContext, useToast } from "@coco/shared/providers";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PrimaryButton, ScreenHeader, SecondaryButton, ToggleField } from "@coco/shared/components";
import type { WeeklySchedule } from "@coco/shared/core/entities";
import { WeeklyScheduleField, isScheduleValid } from "@/components/WeeklyScheduleField";
import { PermissionFields, type Permissions } from "../components/PermissionFields";
import { InviteCode, type Invite } from "../components/InviteCode";

type Notify = Partial<Record<StaffNotifyTopic, boolean>>;

export const StaffDetailScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const { params } = useRoute<any>();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { staff, fetchStaff, saveAccess, removeStaff } = useBusinessStaff();

	const member = staff.find((s) => s.id === params.linkId);
	const [perms, setPerms] = useState<Permissions>({});
	const [notify, setNotify] = useState<Notify>({});
	const [schedule, setSchedule] = useState<WeeklySchedule | null>(null);
	const [saving, setSaving] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const validation = useFormErrors();
	const supabase = useSupabaseContext();
	const { showToast } = useToast();
	// Entró con un código, sin cuenta: si pierde la sesión se le puede dar otro. null = tiene cuenta propia.
	const [device, setDevice] = useState<string | null>(null);
	const [invite, setInvite] = useState<Invite | null>(null);
	const [renewing, setRenewing] = useState(false);

	useEffect(() => {
		fetchStaff();
	}, [fetchStaff]);

	const userId = member?.userId;
	useEffect(() => {
		if (!userId) return;
		supabase
			.from("staff_devices")
			.select("device")
			.eq("user_id", userId)
			.maybeSingle()
			.then(({ data }) => setDevice(data ? (data.device ?? "un aparato") : null));
	}, [supabase, userId]);

	const relink = async () => {
		if (!member) return;
		setRenewing(true);
		const { data, error } = await supabase.rpc("staff_invite_relink", { p_link_id: member.id });
		setRenewing(false);
		if (error) return validation.notice.show("error", friendlyMessage(error.message, "No se pudo crear el código. Inténtalo de nuevo."));
		setInvite(data as unknown as Invite);
	};

	// Se llenan las casillas una sola vez, cuando llega el vínculo.
	useEffect(() => {
		if (!member || loaded) return;
		setPerms(member.permissions);
		setNotify(member.notify);
		setSchedule(member.schedule);
		setLoaded(true);
	}, [member, loaded]);

	const { errorOf, validate } = validation.check({ schedule: !isScheduleValid(schedule) && "Revisa días y horas (formato 24 h)" });

	const handleSave = async () => {
		if (!member || !validate()) return;
		setSaving(true);
		try {
			await saveAccess(member.id, perms, notify, schedule ? { ...schedule, days: [...schedule.days].sort() } : null);
			navigation.goBack();
		} catch (err: any) {
			validation.notice.show("error", err?.message || "No se pudieron guardar los cambios.");
		} finally {
			setSaving(false);
		}
	};

	const handleRemove = () => {
		if (!member) return;
		showDialog({
			title: "Quitar trabajador",
			message: `${member.name} dejará de tener acceso a tu negocio.`,
			intent: "error",
			type: "options",
			onConfirm: () => {
				removeStaff(member.id)
					.then(() => navigation.goBack())
					.catch(() => showDialog({ title: "Error", message: "No se pudo completar la acción.", intent: "error" }));
			},
		});
	};

	if (invite && member) {
		return (
			<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
				<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
					<ScreenHeader step title={`Enlazar a ${member.name}`} onBack={() => setInvite(null)} fontSizeTitle={FontSize.xl} />
				</View>
				<InviteCode
					key={invite.code}
					invite={invite}
					onRedeemed={() => {
						showToast(`${member.name} volvió a entrar`);
						navigation.goBack();
					}}
					onDone={() => setInvite(null)}
					onRenew={relink}
					renewing={renewing}
					notice={validation.notice}
				/>
			</View>
		);
	}

	return (
		<View style={[styles.container, { backgroundColor: colors.backgroundLight }]}>
			<View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight }}>
				<ScreenHeader step title={member?.name ?? "Trabajador"} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			</View>

			<ScrollView
				contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}
				keyboardShouldPersistTaps="handled"
			>
				{member?.status === "suspended" && (
					<Text style={{ color: colors.error }}>
						La plataforma suspendió a este trabajador: no puede entrar a tu negocio hasta que se restablezca.
					</Text>
				)}
				<Text style={{ color: colors.textSecondaryLight }}>
					Marca solo lo que esta persona puede hacer. Los datos bancarios, tu saldo con Coco, los datos del negocio y
					el equipo son solo tuyos.
				</Text>
				{!!device && (
					<Text style={{ color: colors.textSecondaryLight }}>
						Entra sin cuenta, desde {device}. Si pierde su sesión, genera un nuevo acceso en «⋯»: conserva permisos e historial.
					</Text>
				)}

				<WeeklyScheduleField
					label="Horario laboral"
					value={schedule}
					onChange={setSchedule}
					activeDescription="Solo puede entrar con su cuenta de colaborador dentro de este horario (zona horaria del negocio). Fuera de él no ve ni hace nada ni recibe avisos."
					inactiveDescription="Sin horario fijo: puede entrar a cualquier hora."
				/>
				<FieldError flush message={errorOf("schedule")} />

				<PermissionFields value={perms} onChange={setPerms} />

				<View style={styles.group}>
					<Text style={[styles.groupTitle, { color: colors.textPrimaryLight }]}>Avisos que recibe</Text>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						Notificaciones del negocio que le llegarán además de a ti.
					</Text>
					{NOTIFY_TOPICS.map((topic) => (
						<ToggleField
							key={topic.key}
							label={topic.label}
							value={notify[topic.key] === true}
							onValueChange={(v) => setNotify((prev) => ({ ...prev, [topic.key]: v }))}
							activeDescription={topic.description}
							inactiveDescription={topic.description}
						/>
					))}
				</View>

			</ScrollView>
			<ActionBar
				notice={validation.notice}
				primary={{ title: "Guardar", onPress: handleSave, loading: saving, disabled: !member }}
				actions={[
					!!device && member?.status === "active" && { label: "Generar nuevo acceso", onPress: relink },
					!!member && { label: "Quitar trabajador", negative: true, onPress: handleRemove },
				]}
			/>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { flex: 1 },
	content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, gap: Spacing.sm },
	group: { marginTop: Spacing.md, gap: Spacing.xs },
	groupTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	buttons: { flexDirection: "row", justifyContent: "center", gap: Spacing.sm, marginTop: Spacing.lg },
});
