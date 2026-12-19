import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { CustomDropdown, InputField, PrimaryButton } from "@coco/shared/components";
import { MultiDropdown } from "@coco/shared/components/MultiDropdown";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useDialog } from "@coco/shared/providers";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listAllUsers, sendPush, type PushAudience } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Body, StackScreen } from "@/components/ui";
import { USER_ROLE } from "@/utils/labels";

const AUDIENCES: { value: PushAudience; label: string }[] = [
	{ value: "all", label: "Todos" },
	{ value: "roles", label: "Por rol" },
	{ value: "users", label: "Por usuario" },
];
const ROLE_OPTIONS = [
	{ value: "client", label: "Clientes" },
	{ value: "business", label: "Dueños de negocio" },
	{ value: "driver", label: "Repartidores" },
];

/** Envío de avisos push: el primer selector elige el tipo de destinatario y de él depende el siguiente. */
export const PushScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const form = useFormErrors();
	const { busy, run } = useRunAction();
	const keys = useFormKeys();
	const [audience, setAudience] = useState<PushAudience>("all");
	const [roles, setRoles] = useState<string[]>([]);
	const [userIds, setUserIds] = useState<string[]>([]);
	const [title, setTitle] = useState("");
	const [body, setBody] = useState("");
	const [errors, setErrors] = useState<{ title?: string; body?: string; target?: string }>({});
	// Las cuentas solo se cargan cuando se elige «Por usuario».
	const users = useAdminData(() => (audience === "users" ? listAllUsers() : Promise.resolve([])), [audience === "users"]);
	const userOptions = useMemo(
		() =>
			(users.data ?? []).map((u) => ({
				value: u.id,
				label: `${u.name || u.email || "Sin nombre"} · ${USER_ROLE[u.role] ?? u.role}`,
			})),
		[users.data],
	);

	const submit = () => {
		const next = {
			title: title.trim() ? undefined : "Escribe el título.",
			body: body.trim() ? undefined : "Escribe el mensaje.",
			target:
				audience === "roles" && roles.length === 0
					? "Elige al menos un rol."
					: audience === "users" && userIds.length === 0
						? "Elige al menos un usuario."
						: undefined,
		};
		setErrors(next);
		form.report(next);
		if (next.title || next.body || next.target) return;
		const who =
			audience === "all"
				? "todos los usuarios"
				: audience === "roles"
					? ROLE_OPTIONS.filter((r) => roles.includes(r.value)).map((r) => r.label.toLowerCase()).join(", ")
					: `${userIds.length} ${userIds.length === 1 ? "usuario" : "usuarios"}`;
		showDialog({
			title: "Enviar aviso",
			message: `Se enviará «${title.trim()}» a ${who}. No se puede deshacer.`,
			type: "options",
			confirmText: "Enviar",
			intent: "primary",
			onConfirm: () => {
				run(async () => {
					const n = await sendPush({ audience, roles, userIds, title: title.trim(), body: body.trim() });
					showDialog(
						n === 0
							? { title: "Sin destinatarios", message: "Nadie del grupo elegido tiene un dispositivo registrado para recibir avisos.", intent: "warning" }
							: { title: "Aviso enviado", message: `Se envió a ${n} ${n === 1 ? "usuario" : "usuarios"}.`, intent: "success" },
					);
					if (n > 0) {
						setTitle("");
						setBody("");
					}
				});
			},
		});
	};

	const label = (text: string) => <Text style={[styles.label, { color: colors.textSecondaryLight }]}>{text}</Text>;

	return (
		<StackScreen title="Enviar avisos" onBack={navigation.goBack}>
			<Body>
				<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
					Manda una notificación push a los dispositivos registrados. Cada envío queda en el registro de actividad.
				</Text>

				<View>
					{label("Enviar a")}
					<CustomDropdown
						options={AUDIENCES}
						value={audience}
						onChange={(v) => {
							if (!v) return;
							setAudience(v as PushAudience);
							setErrors((e) => ({ ...e, target: undefined }));
						}}
						colors={colors}
					/>
				</View>

				{audience === "roles" && (
					<View>
						{label("Roles")}
						<MultiDropdown
							placeholder="Selecciona uno o varios roles"
							options={ROLE_OPTIONS}
							values={roles}
							onChange={setRoles}
							allLabel="Todos los roles"
							colors={colors}
						/>
					</View>
				)}
				{audience === "users" && (
					<View>
						{label("Usuarios")}
						<MultiDropdown
							placeholder={users.loading ? "Cargando usuarios…" : "Selecciona uno o varios usuarios"}
							options={userOptions}
							values={userIds}
							onChange={setUserIds}
							allLabel="Todos los usuarios"
							colors={colors}
						/>
					</View>
				)}
				{!!errors.target && <Text style={[styles.error, { color: colors.error }]}>{errors.target}</Text>}

				<InputField label="Título" value={title} onChangeText={setTitle} maxLength={60} error={errors.title} placeholder="Ej. Mantenimiento programado" {...keys.next(0)} />
				<InputField label="Mensaje" value={body} onChangeText={setBody} maxLength={240} {...keys.field(1)} multiline lines={4} error={errors.body} placeholder="Ej. Hoy a las 11 pm la plataforma estará en mantenimiento." />

				<BottomNotice notice={form.notice} />
				<PrimaryButton title="Enviar aviso" loading={busy} onPress={submit} />
			</Body>
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	label: { fontSize: FontSize.sm, fontWeight: FontWeight.semibold, marginBottom: 6, marginLeft: 5 },
	error: { fontSize: FontSize.sm, marginTop: -Spacing.xs },
});
