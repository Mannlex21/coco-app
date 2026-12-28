import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { StickyFooter, useNotice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useAdQuery } from "@coco/shared/hooks/supabase/useAds";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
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

/** Saldo para anuncios: se compra en una hoja con la tienda del dispositivo; en la web solo se consulta. */
export const AdSaldoScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const notice = useNotice();
	const { height } = useWindowDimensions();
	const { showToast } = useToast();
	const business = useAppStore((s) => s.activeBusiness);
	const businessId = business?.id;
	const statement = useAdQuery<Statement>("ad_statement", businessId ? { p_business: businessId } : null);
	const [packs, setPacks] = useState<AdPack[] | null>(null);
	const [chosen, setChosen] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	const [buying, setBuying] = useState(false);
	// Saldo que había al pagar: la hoja sigue abierta hasta que suba.
	const [before, setBefore] = useState<number | null>(null);
	const busy = buying || before !== null;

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
	const balance = statement.data?.balance;
	useEffect(() => {
		if (before === null) return;
		const done = (message: string) => {
			setBefore(null);
			setOpen(false);
			showToast(message);
		};
		if (balance !== undefined && balance > before) return done("Saldo actualizado");
		const timers = [1000, 3000, 6000, 10000].map((ms) => setTimeout(reload, ms));
		// Si la tienda tarda en avisar, no se deja al dueño esperando en la hoja.
		timers.push(setTimeout(() => done("Compra recibida. El saldo aparece en un momento."), 15000));
		return () => timers.forEach(clearTimeout);
	}, [before, balance, reload, showToast]);

	const pack = packs?.find((p) => p.id === chosen) ?? packs?.[0];
	const buy = async () => {
		if (!pack || balance === undefined) return;
		notice.hide();
		setBuying(true);
		try {
			const result = await pack.buy();
			if (result === "bought") setBefore(balance);
			else if (result === "pending") notice.show("info", "Pago pendiente: se abona cuando la tienda confirme.");
		} catch (error) {
			console.error("Error comprando saldo:", error);
			notice.show("error", "La tienda no completó la compra. Inténtalo de nuevo.");
		} finally {
			setBuying(false);
		}
	};

	const close = () => {
		notice.hide();
		setOpen(false);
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
						{!storeAvailable ? (
							<Note>Compra saldo desde la app en tu celular o tablet.</Note>
						) : !packs ? (
							<Note>Cargando paquetes…</Note>
						) : (
							packs.length === 0 && <Note>La compra de saldo todavía no está disponible.</Note>
						)}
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
							<PrimaryButton title="Comprar saldo" onPress={() => setOpen(true)} />
						</StickyFooter>
					)}
					<AnimatedModal
						visible={open}
						onRequestClose={() => !busy && close()}
						dismissOnBackdrop={!busy}
						variant="sheet"
						handle={<Text style={[styles.title, { color: colors.textPrimaryLight }]}>Comprar saldo</Text>}
					>
						<View style={[styles.sheet, { backgroundColor: colors.surfaceLight, maxHeight: height * 0.7 }]}>
							<ScrollView style={styles.packs} contentContainerStyle={styles.packList}>
								{packs?.map((p) => (
									<OptionRow key={p.id} type="radio" label={`$${p.amount} de saldo`} trailing={p.price} selected={p.id === pack?.id} onPress={() => setChosen(p.id)} disabled={busy} />
								))}
								<Note>Se paga en la tienda de tu dispositivo. El saldo no vence y sirve para el banner y para destacar.</Note>
							</ScrollView>
							<SheetActions cancelTitle="Cerrar" onCancel={close} confirmTitle="Comprar" onConfirm={buy} loading={busy} notice={notice} />
						</View>
					</AnimatedModal>
				</>
			)}
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	content: { padding: Spacing.md, gap: Spacing.md },
	balance: { fontSize: FontSize.hero, fontWeight: FontWeight.bold },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	sheet: { flexShrink: 1, padding: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.sm },
	packs: { flexGrow: 0, flexShrink: 1 },
	packList: { gap: Spacing.sm },
});
