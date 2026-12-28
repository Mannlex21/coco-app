import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { StickyFooter, useNotice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAdQuery } from "@coco/shared/hooks/supabase/useAds";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers";
import { useToast } from "@coco/shared/providers/ToastContext";
import { countOf } from "@coco/shared/utils/plural";
import { getAdPacks, storeAvailable, type AdPack } from "@/utils/adPurchases";
import { Card, Line, Note, Waiting } from "./AdParts";
import { money } from "./format";

interface Statement {
	balance: number;
	movements: { kind: "purchase" | "refund" | "click" | "banner" | "banner_return"; amount: number; at: string; count: number }[];
}

const movementLabel = (m: Statement["movements"][number]) =>
	({
		purchase: "Compra de saldo",
		refund: "Reembolso de la tienda",
		click: countOf(m.count, "clic"),
		banner: "Banner apartado",
		banner_return: "Banner devuelto",
	})[m.kind];

/** Saldo para anuncios: se compra en la tienda del dispositivo; en la web solo se consulta. */
export const AdSaldoScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const notice = useNotice();
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const business = useAppStore((s) => s.activeBusiness);
	const businessId = business?.id;
	const statement = useAdQuery<Statement>("ad_statement", businessId ? { p_business: businessId } : null);
	const [packs, setPacks] = useState<AdPack[] | null>(null);
	const [chosen, setChosen] = useState<string | null>(null);
	const [buying, setBuying] = useState(false);
	const [waiting, setWaiting] = useState(0);

	useEffect(() => {
		if (!businessId) return;
		getAdPacks(businessId)
			.then(setPacks)
			.catch((error) => {
				console.error("Error cargando paquetes de saldo:", error);
				setPacks([]);
			});
	}, [businessId]);

	// El abono llega de la tienda a la base unos segundos después: se vuelve a consultar.
	const { reload } = statement;
	useEffect(() => {
		if (!waiting) return;
		const timers = [2000, 6000, 15000].map((ms) => setTimeout(reload, ms));
		return () => timers.forEach(clearTimeout);
	}, [waiting, reload]);

	const pack = packs?.find((p) => p.id === chosen) ?? packs?.[0];
	const buy = async () => {
		if (!pack) return;
		setBuying(true);
		try {
			const result = await pack.buy();
			if (result === "bought") {
				showToast("Compra recibida. El saldo aparece en unos segundos.");
				setWaiting((n) => n + 1);
			} else if (result === "pending") {
				showDialog({ title: "Pago pendiente", message: "El saldo se abona cuando la tienda confirme el pago.", intent: "info" });
			}
		} catch (error) {
			console.error("Error comprando saldo:", error);
			showDialog({ title: "No se pudo comprar", message: "La tienda no completó la compra. Inténtalo de nuevo.", intent: "error" });
		} finally {
			setBuying(false);
		}
	};

	const data = statement.data;
	return (
		<View style={[styles.flex, { backgroundColor: colors.backgroundLight }]}>
			<ScreenHeader step title="Saldo para anuncios" subtitle={business?.name} onBack={() => navigation.goBack()} fontSizeTitle={FontSize.xl} />
			{!data ? (
				<Waiting failed={statement.error} onRetry={statement.reload} />
			) : (
				<>
					<ScrollView contentContainerStyle={styles.content}>
						<Card>
							<Note>Disponible</Note>
							<Text style={[styles.balance, { color: data.balance < 0 ? colors.error : colors.textPrimaryLight }]}>{money(data.balance)}</Text>
						</Card>
						<FormSection title="Comprar saldo">
							{!storeAvailable ? (
								<Note>Compra saldo desde la app en tu celular o tablet.</Note>
							) : !packs ? (
								<Note>Cargando paquetes…</Note>
							) : packs.length === 0 ? (
								<Note>La compra de saldo todavía no está disponible.</Note>
							) : (
								<>
									{packs.map((p) => (
										<OptionRow key={p.id} type="radio" label={`$${p.amount} de saldo`} trailing={p.price} selected={p.id === pack?.id} onPress={() => setChosen(p.id)} disabled={buying} />
									))}
									<Note>Se paga en la tienda de tu dispositivo. El saldo no vence y sirve para el banner y para destacar.</Note>
								</>
							)}
						</FormSection>
						<FormSection title="Movimientos">
							{data.movements.length === 0 && <Note>Sin movimientos todavía.</Note>}
							{data.movements.map((m, i) => (
								<Line
									key={`${m.at}-${i}`}
									label={`${movementLabel(m)} · ${new Date(m.at).toLocaleDateString("es-MX", { day: "numeric", month: "short" })}`}
									value={`${m.amount > 0 ? "+" : ""}${money(m.amount)}`}
								/>
							))}
						</FormSection>
					</ScrollView>
					{!!pack && (
						<StickyFooter notice={notice} bar>
							<PrimaryButton title="Comprar saldo" loading={buying} onPress={buy} />
						</StickyFooter>
					)}
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md },
	balance: { fontSize: FontSize.hero, fontWeight: FontWeight.bold },
});
