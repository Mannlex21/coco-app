import { SoftKeyboardAvoidingView } from "@coco/shared/components/SoftKeyboardAvoidingView";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { BottomNotice } from "@coco/shared/components/StickyFooter";
import { useFormErrors } from "@coco/shared/hooks/useFormErrors";
import { useEffect, useState } from "react";
import {
	View,
	StyleSheet,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import {
	FontSize,
	FontWeight,
	Spacing,
	BorderRadius,
} from "@coco/shared/config/theme";
import {
	ScreenHeader,
	InputField,
	PrimaryButton,
} from "@coco/shared/components";
import { useUser, useHasPassword } from "@coco/shared/hooks";
import type { DeletionSummary } from "@coco/shared/hooks/supabase/useUser";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { FormSection } from "@coco/shared/components/FormHeadings";

const CONFIRM_WORD = "ELIMINAR";

const plural = (n: number, one: string, many: string) =>
	`${n} ${n === 1 ? one : many}`;

export const DeleteAccountScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const insets = useSafeAreaInsets();
	const validation = useFormErrors();
	const { getDeletionSummary, deleteAccount } = useUser();
	// Cuenta solo de Google: no tiene contraseña de Coco; se confirma escribiendo ELIMINAR.
	const hasPassword = useHasPassword();
	const [summary, setSummary] = useState<DeletionSummary | null>(null);
	const [loadError, setLoadError] = useState(false);
	const [password, setPassword] = useState("");
	const [deleting, setDeleting] = useState(false);
	const keys = useFormKeys();

	useEffect(() => {
		getDeletionSummary()
			.then(setSummary)
			.catch(() => setLoadError(true));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const blockers: string[] = [];
	if (summary && summary.ordersInProgress > 0)
		blockers.push(
			`Tienes ${plural(summary.ordersInProgress, "pedido en curso", "pedidos en curso")}. Termínalos o cancélalos primero.`,
		);
	if (summary && summary.debt > 0)
		blockers.push(
			`Tienes un adeudo de $${summary.debt.toFixed(2)} con la plataforma. Liquídalo primero.`,
		);
	if (summary?.cashToHand)
		blockers.push(
			`Tienes $${summary.cashToHand.toFixed(2)} en efectivo de pedidos que el negocio no ha confirmado. Entrégalo y pide que lo confirme.`,
		);
	if (summary?.refundsPending)
		blockers.push(
			`Te falta devolver ${plural(summary.refundsPending, "apartado", "apartados")} a tus clientes. Devuélvelos y sube el comprobante.`,
		);

	const { errorOf, validate } = validation.check({
		password: hasPassword
			? !password && "Escribe tu contraseña"
			: password.trim().toUpperCase() !== CONFIRM_WORD && `Escribe ${CONFIRM_WORD} para confirmar`,
	});

	const handleDelete = async () => {
		if (!validate()) return;
		setDeleting(true);
		try {
			await deleteAccount(hasPassword ? password : null);
			// La sesión se cierra y la app vuelve al inicio sola.
		} catch (error: any) {
			setDeleting(false);
			validation.notice.show("error", error?.message ?? "Inténtalo de nuevo en un momento.");
		}
	};

	const Item = ({
		icon,
		text,
		color,
	}: {
		icon: keyof typeof Ionicons.glyphMap;
		text: string;
		color?: string;
	}) => (
		<View style={styles.item}>
			<Ionicons
				name={icon}
				size={20}
				color={color ?? colors.textSecondaryLight}
			/>
			<Text style={[styles.itemText, { color: colors.textPrimaryLight }]}>
				{text}
			</Text>
		</View>
	);

	return (
		<SoftKeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				step
				title="Eliminar cuenta"
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<FormScrollView
				contentContainerStyle={[
					styles.content,
					{ paddingBottom: insets.bottom + Spacing.lg },
				]}
				keyboardShouldPersistTaps="handled"
			>
				<View style={styles.hero}>
					<Ionicons name="warning" size={44} color={colors.error} />
					<FormSection title="Esta acción no se puede deshacer" />
				</View>

				{(!summary || hasPassword === null) && !loadError && (
					<ActivityIndicator color={accent} />
				)}
				{loadError && (
					<Text style={{ color: colors.error }}>
						No pudimos revisar tu cuenta. Revisa tu conexión y
						vuelve a intentarlo.
					</Text>
				)}

				{summary && hasPassword !== null && (
					<>
						<FormSection title="Qué se elimina" />
						<Item
							icon="person-outline"
							text="Tu perfil: nombre, teléfono, correo y foto, y tu acceso a Coco."
						/>
						<Item
							icon="notifications-off-outline"
							text="Tus notificaciones y tus dispositivos registrados."
						/>
						{summary.businessesDeleted > 0 && (
							<Item
								icon="storefront-outline"
								text={`${plural(summary.businessesDeleted, "negocio sin pedidos", "negocios sin pedidos")} con todo su catálogo, imágenes y configuración.`}
							/>
						)}

						{(summary.businessesKept > 0 ||
							summary.ordersKept > 0) && (
							<>
								<FormSection title="Qué se conserva" />
								{summary.ordersKept > 0 && (
									<Item
										icon="receipt-outline"
										text={`${plural(summary.ordersKept, "pedido", "pedidos")} de tu historial, sin tu nombre ni tus datos de contacto. Los clientes y repartidores que participaron en ellos lo siguen viendo.`}
									/>
								)}
								{summary.businessesKept > 0 && (
									<Item
										icon="pause-circle-outline"
										text={`${plural(summary.businessesKept, "negocio con pedidos", "negocios con pedidos")}: se desactiva${summary.businessesKept === 1 ? "" : "n"} y se le${summary.businessesKept === 1 ? "" : "s"} quita el teléfono, el logo y la portada, pero no se borra${summary.businessesKept === 1 ? "" : "n"}.`}
									/>
								)}
							</>
						)}

						{blockers.length > 0 ? (
							<View
								style={[
									styles.blockBox,
									{
										borderColor: colors.error,
										backgroundColor: colors.errorLight,
									},
								]}
							>
								<Text
									style={[
										styles.blockTitle,
										{ color: colors.error },
									]}
								>
									Todavía no puedes eliminarla
								</Text>
								{blockers.map((b) => (
									<Text
										key={b}
										style={{ color: colors.error }}
									>
										• {b}
									</Text>
								))}
							</View>
						) : (
							<>
								<FormSection
									title={
										hasPassword
											? "Confirma con tu contraseña"
											: `Escribe ${CONFIRM_WORD} para confirmar`
									}
								/>
								<InputField
									label={hasPassword ? "Contraseña" : CONFIRM_WORD}
									value={password}
									onChangeText={setPassword}
									secureTextEntry={!!hasPassword}
									autoCapitalize={hasPassword ? "none" : "characters"}
									editable={!deleting}
									{...keys.last(0)}
									error={errorOf("password")}
								/>
								<BottomNotice notice={validation.notice} />
								<PrimaryButton
									title="Eliminar mi cuenta definitivamente"
									onPress={handleDelete}
									loading={deleting}
									style={{ backgroundColor: colors.error }}
								/>
							</>
						)}
					</>
				)}
			</FormScrollView>
		</SoftKeyboardAvoidingView>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	hero: { alignItems: "center", gap: Spacing.sm, marginVertical: Spacing.md },
	item: { flexDirection: "row", gap: Spacing.md, alignItems: "flex-start" },
	itemText: { flex: 1, fontSize: FontSize.md, lineHeight: 21 },
	blockBox: {
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
		gap: Spacing.xs,
		marginTop: Spacing.md,
	},
	blockTitle: { fontWeight: FontWeight.bold },
});
