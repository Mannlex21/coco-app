// QR y código de un solo uso de un trabajador (alta o volver a entrar), con su cuenta atrás.
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useSupabaseContext } from "@coco/shared/providers";
import { PrimaryButton } from "@coco/shared/components";
import { FormScrollView } from "@coco/shared/components/FormScrollView";
import { StickyFooter, type Notice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { QrCode } from "@/components/QrCode";
import { LINK_URL, staffLink } from "@/screens/Kitchen/kitchen";

export interface Invite {
	code: string;
	expires_at: string;
}

interface Props {
	invite: Invite;
	/** La invitación desapareció: el trabajador ya entró. */
	onRedeemed: () => void;
	onDone: () => void;
	onRenew: () => void;
	renewing: boolean;
	notice: Notice;
}

const secondsLeft = (invite: Invite) => Math.max(0, Math.round((Date.parse(invite.expires_at) - Date.now()) / 1000));

/** Montarlo con `key={invite.code}`: cada código lleva su propia cuenta atrás. */
export const InviteCode = ({ invite, onRedeemed, onDone, onRenew, renewing, notice }: Props) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const [left, setLeft] = useState(() => secondsLeft(invite));
	const muted = { color: colors.textSecondaryLight, textAlign: "center" as const };

	useEffect(() => {
		let done = false;
		const timer = setInterval(async () => {
			const seconds = secondsLeft(invite);
			setLeft(seconds);
			if (seconds <= 0 || seconds % 3 !== 0) return;
			const { data, error } = await supabase.from("staff_invites").select("code").eq("code", invite.code).maybeSingle();
			if (done || error || data) return;
			done = true;
			onRedeemed();
		}, 1000);
		return () => {
			done = true;
			clearInterval(timer);
		};
		// Con el QR a la vista no cambia a quién se avisa.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [invite, supabase]);

	return (
		<>
			<FormScrollView contentContainerStyle={styles.content}>
				{left > 0 ? (
					<>
						<QrCode value={staffLink(invite.code)} label="Código QR para entrar" />
						<Text selectable style={[styles.code, { color: colors.textPrimaryLight }]}>
							{invite.code.slice(0, 3)} {invite.code.slice(3)}
						</Text>
						<Text style={muted}>Que escanee el QR con su cámara o desde Coco Negocios, o que escriba el código en:</Text>
						<Text selectable style={[styles.url, { color: colors.textPrimaryLight }]}>{LINK_URL}</Text>
						<Text style={muted}>
							Vence en {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} y sirve una sola vez.
						</Text>
					</>
				) : (
					<Text style={muted}>El código venció. Crea otro.</Text>
				)}
			</FormScrollView>
			<StickyFooter notice={notice} bar>
				{left > 0 ? (
					<PrimaryButton title="Listo" onPress={onDone} />
				) : (
					<PrimaryButton title="Crear otro código" onPress={onRenew} loading={renewing} />
				)}
			</StickyFooter>
		</>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.lg, gap: Spacing.md, alignItems: "center" },
	code: { fontSize: 40, fontWeight: FontWeight.bold, letterSpacing: 4 },
	url: { fontSize: FontSize.md, fontWeight: FontWeight.bold, textAlign: "center" },
});
