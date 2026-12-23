import { AppSwitch } from "@coco/shared/components/AppSwitch";
import React from "react";
import { StyleSheet } from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { getNoticePrefs, setNotice, type AdminNotice } from "@/api/admin";
import { useAdminData } from "@/hooks/useAdminData";
import { useRunAction } from "@/hooks/useRunAction";
import { Body, Card, ErrorState, Loading, Row, StackScreen } from "@/components/ui";

const NOTICES: { type: AdminNotice; title: string; subtitle: string }[] = [
	{ type: "admin_approval", title: "Altas por aprobar", subtitle: "Negocios y repartidores nuevos" },
	{ type: "admin_receipt", title: "Comprobantes de pago", subtitle: "Pagos por transferencia por revisar" },
	{ type: "admin_report", title: "Reportes en disputa", subtitle: "Espera de mandados y carga de fletes" },
	{ type: "admin_access", title: "Acceso de administrador", subtitle: "Cuentas que piden entrar a esta app" },
	{ type: "admin_zone_fee", title: "Zonas sin tarifa", subtitle: "Un cliente intentó pedir donde falta precio de envío" },
];

export const NoticesScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const { busy, run } = useRunAction();
	const { data, loading, error, reload } = useAdminData(getNoticePrefs, []);

	return (
		<StackScreen title="Mis avisos" onBack={navigation.goBack}>
			{loading ? (
				<Loading />
			) : error || !data ? (
				<ErrorState message={error ?? ""} onRetry={reload} />
			) : (
				<Body>
					<Text style={[styles.intro, { color: colors.textSecondaryLight }]}>
						Avisos que llegan a tu cuenta. Apagado no se envía ni aparece en la bandeja.
					</Text>
					<Card style={styles.flush}>
						{NOTICES.map((n, i) => (
							<Row
								key={n.type}
								last={i === NOTICES.length - 1}
								title={n.title}
								subtitle={n.subtitle}
								right={
									<AppSwitch
										accessibilityLabel={n.title}
										value={data[n.type] ?? true}
										disabled={busy}
										onValueChange={async (on) => {
											if (await run(() => setNotice(n.type, on))) reload();
										}}
									/>
								}
							/>
						))}
					</Card>
				</Body>
			)}
		</StackScreen>
	);
};

const styles = StyleSheet.create({
	intro: { fontSize: FontSize.md },
	flush: { paddingVertical: 0, gap: 0 },
});
