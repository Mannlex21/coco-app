import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { PrimaryButton } from "@coco/shared/components";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";

/**
 * ¿De todos modos se hizo? En un pedido o cita cancelado (también «no asistió») avisa al admin.
 * Con `waiting` (envío aceptado que lleva más de 1 h sin repartidor) lo cierra como entregado.
 */
export const ReceivedPrompt = ({ orderId, isService, waiting }: { orderId: string; isService: boolean; waiting?: boolean }) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const [ask, setAsk] = useState(false);
	const [sending, setSending] = useState(false);

	useEffect(() => {
		supabase
			.from("orders")
			.select("accepted_at, client_says_received_at, created_at, scheduled_for")
			.eq("id", orderId)
			.maybeSingle()
			.then(({ data }) => {
				if (!data?.accepted_at) return setAsk(false);
				const scheduled = Date.parse(data.scheduled_for ?? "") || 0;
				setAsk(
					waiting
						? Date.now() - Math.max(Date.parse(data.accepted_at), scheduled) > 3_600_000
						: !data.client_says_received_at && Date.now() - Math.max(Date.parse(data.created_at ?? "") || 0, scheduled) < 7 * 86400000,
				);
			});
	}, [supabase, orderId, waiting]);

	if (!ask) return null;

	const send = async () => {
		setSending(true);
		const { error } = await supabase.rpc("client_confirm_received", { p_order_id: orderId });
		setSending(false);
		if (error) return showDialog({ title: "No se pudo enviar", message: error.message, intent: "error" });
		setAsk(false);
		showDialog({ title: "Gracias", message: waiting ? "Marcamos tu pedido como entregado." : "Lo vamos a revisar.", intent: "success" });
	};

	const press = () =>
		showDialog({
			title: isService ? "¿Ya te atendieron?" : "¿Ya lo recibiste?",
			message: waiting
				? "El pedido se marcará como entregado. Confirma solo si ya lo tienes."
				: "Avisaremos a soporte para revisarlo. Confirma solo si de verdad pasó.",
			type: "options",
			confirmText: "Sí, confirmar",
			cancelText: "Volver",
			intent: "primary",
			onConfirm: send,
		});

	return (
		<View style={{ gap: Spacing.sm }}>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				{isService
					? "¿Sí asististe y te atendieron? Avísanos."
					: waiting
						? "¿Ya te entregaron este pedido? Avísanos."
						: "¿Este pedido se canceló pero sí te lo entregaron? Avísanos."}
			</Text>
			<PrimaryButton title={isService ? "Sí me atendieron" : "Sí lo recibí"} loading={sending} onPress={press} />
		</View>
	);
};
