import { useCallback, useState } from "react";
import { View, StyleSheet, ScrollView, Share } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MyStaffMembership } from "@coco/shared/core/entities";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useMyStaffMemberships } from "@coco/shared/hooks/supabase/useMyStaffMemberships";
import { useBusiness } from "@coco/shared/hooks/supabase/useBusiness";
import { useDialog } from "@coco/shared/providers";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useBusinessStore } from "@coco/shared/hooks/useBusinessStore";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { PrimaryButton, ScreenHeader, SecondaryButton } from "@coco/shared/components";

/** Lado del trabajador: genera su código, acepta invitaciones y ve (o deja) los negocios donde trabaja. */
export const MyStaffScreen = () => {
	const { colors } = useTheme();
	const navigation = useNavigation();
	const insets = useSafeAreaInsets();
	const { showDialog } = useDialog();
	const { memberships, refresh, respond, leave, generateCode } = useMyStaffMemberships();
	const { refetch } = useBusiness();
	const setAccessMode = useAppStore((s) => s.setAccessMode);
	const accessMode = useAppStore((s) => s.accessMode);
	const ownedCount = useBusinessStore((s) => s.businesses.length);
	const [code, setCode] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);

	useFocusEffect(
		useCallback(() => {
			refresh();
		}, [refresh]),
	);

	const fail = (title: string, err: any) =>
		showDialog({ title, message: err?.message ?? "Inténtalo de nuevo.", intent: "error" });

	const handleGenerate = async () => {
		setLoading(true);
		try {
			setCode(await generateCode());
		} catch (err) {
			fail("No se pudo generar", err);
		} finally {
			setLoading(false);
		}
	};

	const handleShare = () =>
		code &&
		Share.share({
			message: `Mi código de trabajador en Coco es ${code}. Escríbelo en Perfil → Trabajadores → Agregar. Vale 24 horas.`,
		});

	const handleRespond = async (m: MyStaffMembership, accept: boolean) => {
		try {
			await respond(m.id, accept);
			// Una cuenta sin negocio propio que acepta su primer empleo entra directo como empleado.
			if (accept && accessMode === "owner" && ownedCount === 0) setAccessMode("staff");
			else await refetch();
		} catch (err) {
			fail("No se pudo responder", err);
		}
	};

	const handleLeave = (m: MyStaffMembership) =>
		showDialog({
			title: "Salir del equipo",
			message: `Dejarás de trabajar en ${m.businessName}.`,
			intent: "error",
			type: "options",
			onConfirm: () => {
				leave(m.id).then(refetch).catch((err) => fail("No se pudo salir", err));
			},
		});

	const pending = memberships.filter((m) => m.status === "pending");
	const current = memberships.filter((m) => m.status !== "pending");

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader title="Trabajar en un negocio" onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			<ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + Spacing.lg }]}>
				{pending.length > 0 && (
					<View style={styles.section}>
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Invitaciones</Text>
						{pending.map((m) => (
							<View key={m.id} style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
								<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{m.businessName}</Text>
								<Text style={{ color: colors.textSecondaryLight }}>Te invitó a trabajar en su equipo.</Text>
								<PrimaryButton title="Aceptar" onPress={() => handleRespond(m, true)} />
								<SecondaryButton title="Rechazar" onPress={() => handleRespond(m, false)} />
							</View>
						))}
					</View>
				)}

				{current.length > 0 && (
					<View style={styles.section}>
						<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Negocios donde trabajo</Text>
						{current.map((m) => (
							<View key={m.id} style={[styles.card, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
								<Text style={{ color: colors.textPrimaryLight, fontWeight: FontWeight.semibold }}>{m.businessName}</Text>
								<Text style={{ color: m.status === "suspended" ? colors.error : colors.textSecondaryLight }}>
									{m.status === "suspended"
										? `Suspendido por la plataforma${m.suspendedNote ? `: ${m.suspendedNote}` : ""}`
										: "Activo"}
								</Text>
								<SecondaryButton title="Salir del equipo" onPress={() => handleLeave(m)} />
							</View>
						))}
					</View>
				)}

				<View style={styles.section}>
					<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Mi código</Text>
					<Text style={{ color: colors.textSecondaryLight }}>
						Dale este código al dueño de un negocio para que te agregue a su equipo. Después te llegará una
						invitación que debes aceptar. Puedes trabajar en varios negocios, incluso tener el tuyo.
					</Text>
					<View style={[styles.codeBox, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}>
						<Text
							style={[styles.code, { color: code ? colors.textPrimaryLight : colors.textSecondaryLight }]}
							selectable
						>
							{code ?? "· · · · · · · ·"}
						</Text>
					</View>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
						El código sirve una sola vez y vence en 24 horas. Al generar uno nuevo, el anterior deja de funcionar.
					</Text>
					<PrimaryButton title={code ? "Generar otro código" : "Generar código"} onPress={handleGenerate} loading={loading} />
					{code && <PrimaryButton title="Compartir" onPress={handleShare} />}
				</View>
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.lg },
	section: { gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	card: { borderRadius: BorderRadius.lg, borderWidth: 1, padding: Spacing.md, gap: Spacing.sm },
	codeBox: { borderRadius: BorderRadius.lg, borderWidth: 1, alignItems: "center", paddingVertical: Spacing.xl },
	code: { fontSize: FontSize.hero, fontWeight: FontWeight.black, letterSpacing: 4 },
});
