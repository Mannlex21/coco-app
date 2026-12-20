import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { PrimaryButton } from "@coco/shared/components";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext } from "@coco/shared/providers";

/** En un pedido o cita que canceló el negocio o el repartidor (también «no asistió»): ¿de todos modos se hizo? */
export const ReceivedPrompt = ({ orderId, isService }: { orderId: string; isService: boolean }) => {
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
			.then(({ data }) =>
				setAsk(
					!!data?.accepted_at &&
						!data.client_says_received_at &&
						Date.now() - Math.max(Date.parse(data.created_at ?? "") || 0, Date.parse(data.scheduled_for ?? "") || 0) < 7 * 86400000,
				),
			);
	}, [supabase, orderId]);

	if (!ask) return null;

	const send = async () => {
		setSending(true);
		const { error } = await supabase.rpc("client_confirm_received", { p_order_id: orderId });
		setSending(false);
		if (error) return showDialog({ title: "No se pudo enviar", message: error.message, intent: "error" });
		setAsk(false);
		showDialog({ title: "Gracias", message: "Lo vamos a revisar.", intent: "success" });
	};

	return (
		<View style={{ gap: Spacing.sm }}>
			<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>
				{isService ? "¿Sí asististe y te atendieron? Avísanos." : "¿Este pedido se canceló pero sí te lo entregaron? Avísanos."}
			</Text>
			<PrimaryButton title={isService ? "Sí me atendieron" : "Sí lo recibí"} loading={sending} onPress={send} />
		</View>
	);
};
