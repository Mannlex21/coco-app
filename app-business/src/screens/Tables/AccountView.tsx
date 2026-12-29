// La cuenta de una mesa: en teléfono es una pantalla; en tablet horizontal y computadora, el panel de al lado.
import { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { Stepper } from "@coco/shared/components/Stepper";
import { FormGroupLabel } from "@coco/shared/components/FormHeadings";
import { Text } from "@coco/shared/components/Typography";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog, useSupabaseContext, useToast } from "@coco/shared/providers";
import { call } from "@coco/shared/tables/api";
import { lineKey, linesCount, linesTotal, money, setQuantity, toItems, type AccountItem, type Floor } from "@coco/shared/tables/logic";
import { friendlyMessage } from "@coco/shared/utils/friendlyError";
import { ChargeSheet, PassSheet } from "./sheets";
import { useAccount, useDraftLines, useDrafts } from "./store";

const STATE_LABEL: Partial<Record<AccountItem["state"], string>> = { sent: "Enviado", prep: "Preparando", ready: "Listo" };

/** Lo que se puede hacer en esta cuenta: enviar, confirmar, quitar, entregar, pasar, cobrar y cerrar. */
export const useAccountActions = (accountId: string, floor: Floor | null, active: boolean) => {
	const supabase = useSupabaseContext();
	const account = useAccount(accountId, active);
	const lines = useDraftLines(accountId);
	const setLines = useDrafts((s) => s.setLines);
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const [busy, setBusy] = useState(false);
	const data = account.data;
	// La base vuelve a comprobarlo: esto solo esconde lo que no se puede.
	const canModify = !!data && !!floor && (floor.is_owner || !data.waiter_id || data.waiter_id === floor.me);

	const fail = (e: unknown) =>
		showDialog({ title: "No se pudo", message: friendlyMessage(e instanceof Error ? e.message : "", "Inténtalo de nuevo."), intent: "error" });

	const run = async (fn: string, args: Record<string, unknown>, done?: string) => {
		setBusy(true);
		try {
			await call(supabase, fn, args);
			if (done) showToast(done);
			await account.reload();
			return true;
		} catch (e) {
			fail(e);
			void account.reload();
			return false;
		} finally {
			setBusy(false);
		}
	};

	const send = async () => {
		const draft = useDrafts.getState().byAccount[accountId];
		if (!draft) return false;
		const sent = await run("table_send", { p_account: accountId, p_items: toItems(draft.lines), p_request: draft.request }, "Enviado a cocina");
		if (sent) setLines(accountId, []);
		return sent;
	};

	return { supabase, account, data, lines, setLines, canModify, busy, run, send, fail };
};

interface Props {
	accountId: string;
	floor: Floor | null;
	active: boolean;
	/** «Agregar»: abrir el menú. Sin él, el menú ya está a un lado. */
	onAdd?: () => void;
	/** La cuenta se cobró o se cerró. */
	onClosed: () => void;
}

export const AccountView = ({ accountId, floor, active, onAdd, onClosed }: Props) => {
	const { colors } = useTheme();
	const { account, data, lines, setLines, canModify, busy, run, send, supabase } = useAccountActions(accountId, floor, active);
	const { showDialog } = useDialog();
	const { showToast } = useToast();
	const [sheet, setSheet] = useState<"pass" | "charge" | null>(null);
	const [charging, setCharging] = useState(false);
	const [chargeError, setChargeError] = useState<string | null>(null);

	if (!data || !floor) {
		return (
			<View style={styles.center}>
				{account.error ? (
					<Text style={{ color: colors.textSecondaryLight, textAlign: "center" }}>{friendlyMessage(account.error, "Sin conexión. Reintentando…")}</Text>
				) : (
					<ActivityIndicator color={colors.businessBg} />
				)}
			</View>
		);
	}
	if (data.status !== "open") {
		return (
			<View style={styles.center}>
				<Text style={{ color: colors.textPrimaryLight }}>Esta cuenta ya se cerró.</Text>
				<SecondaryButton title="Volver a las mesas" onPress={onClosed} />
			</View>
		);
	}

	const by = (...states: AccountItem["state"][]) => data.items.filter((i) => states.includes(i.state));
	const fromQr = by("client");
	const ready = by("ready");
	const kitchen = by("sent", "prep");
	const served = by("served");
	const strong = { color: colors.textPrimaryLight };
	const muted = { color: colors.textSecondaryLight };
	const sentSomething = data.total > 0;

	const remove = (item: AccountItem) =>
		showDialog({
			type: "options",
			intent: "error",
			title: "Quitar de la cuenta",
			message: `${item.quantity}× ${item.name}`,
			confirmText: "Quitar",
			cancelText: "Cancelar",
			onConfirm: () => void run("table_item_remove", { p_item: item.id }),
		});

	const cancel = () =>
		showDialog({
			type: "options",
			intent: "error",
			title: "Cerrar sin cobrar",
			message: sentSomething ? "Lo que está en cocina se cancela y no se cobra." : "La mesa queda libre.",
			confirmText: "Cerrar mesa",
			cancelText: "Volver",
			onConfirm: async () => {
				if (await run("table_cancel", { p_account: accountId })) {
					setLines(accountId, []);
					onClosed();
				}
			},
		});

	const charge = async (method: "cash" | "terminal", received: number | null) => {
		setCharging(true);
		setChargeError(null);
		try {
			const back = await call<number>(supabase, "table_charge", { p_account: accountId, p_method: method, p_total: data.total, p_received: received });
			setSheet(null);
			setLines(accountId, []);
			showToast(back > 0 ? `Pagada. Cambio: ${money(back)}` : "Mesa pagada");
			onClosed();
		} catch (e) {
			setChargeError(e instanceof Error ? e.message : "No se pudo cobrar.");
			void account.reload();
		} finally {
			setCharging(false);
		}
	};

	const group = (title: string, items: AccountItem[], removable: boolean) =>
		items.length > 0 && (
			<View style={styles.group}>
				<FormGroupLabel>{title}</FormGroupLabel>
				{items.map((item) => (
					<View key={item.id} style={styles.line}>
						<View style={styles.grow}>
							<Text style={strong}>
								{item.quantity}× {item.name}
							</Text>
							{(item.modifiers.length > 0 || !!item.note) && (
								<Text style={[styles.detail, muted]}>{[...item.modifiers, item.note].filter(Boolean).join(" · ")}</Text>
							)}
						</View>
						{!!STATE_LABEL[item.state] && <Text style={[styles.detail, muted]}>{STATE_LABEL[item.state]}</Text>}
						<Text style={strong}>{money(item.quantity * item.unit_price)}</Text>
						{removable && (
							<TouchableOpacity onPress={() => remove(item)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Quitar ${item.name}`}>
								<Ionicons name="close-circle-outline" size={22} color={colors.error} />
							</TouchableOpacity>
						)}
					</View>
				))}
			</View>
		);

	const canRemoveSent = floor.can_charge;
	const showCharge = floor.can_charge && sentSomething;
	const showCancel = floor.can_charge || (canModify && !sentSomething);

	return (
		<View style={styles.flex}>
			<ScrollView style={styles.flex} contentContainerStyle={styles.content}>
				<View style={styles.line}>
					<Text style={[styles.grow, muted]}>
						Responsable: <Text style={[styles.bold, strong]}>{data.waiter_name ?? "Sin asignar"}</Text>
						{data.waiter_id === floor.me ? " (tú)" : ""}
						{data.people ? ` · ${data.people} pers.` : ""}
					</Text>
					{canModify && floor.waiters.length > 1 && (
						<TouchableOpacity onPress={() => setSheet("pass")} hitSlop={12} accessibilityRole="button">
							<Text style={[styles.bold, { color: colors.businessBg }]}>Cambiar</Text>
						</TouchableOpacity>
					)}
				</View>
				{data.bill_requested && <Text style={[styles.bold, { color: colors.warning }]}>El cliente pidió la cuenta</Text>}
				{!canModify && <Text style={muted}>La atiende otra persona: solo puedes verla{floor.can_charge ? " y cobrarla" : ""}.</Text>}

				{fromQr.length > 0 && (
					<>
						{group("Pedido desde el QR · sin confirmar", fromQr, canModify)}
						{canModify && <PrimaryButton title="Confirmar y enviar" onPress={() => void run("table_confirm", { p_account: accountId }, "Enviado a cocina")} loading={busy} />}
					</>
				)}
				{ready.length > 0 && (
					<>
						{group("Listo para llevar", ready, canRemoveSent)}
						{canModify && <SecondaryButton title="Entregado" onPress={() => void run("table_serve", { p_account: accountId })} disabled={busy} />}
					</>
				)}
				{group("En cocina", kitchen, canRemoveSent)}
				{group("En la mesa", served, canRemoveSent)}

				{lines.length > 0 && (
					<View style={styles.group}>
						<FormGroupLabel>Por enviar</FormGroupLabel>
						{lines.map((line) => {
							const key = lineKey(line);
							const detail = [...line.modifiers.map((m) => m.name), line.note].filter(Boolean).join(" · ");
							return (
								<View key={key} style={styles.line}>
									<View style={styles.grow}>
										<Text style={strong}>{line.name}</Text>
										<Text style={[styles.detail, muted]}>
											{money(line.unitPrice * line.quantity)}
											{detail ? ` · ${detail}` : ""}
										</Text>
									</View>
									<Stepper
										small
										trash={line.quantity === 1}
										value={line.quantity}
										onMinus={() => setLines(accountId, setQuantity(lines, key, line.quantity - 1))}
										onPlus={() => setLines(accountId, setQuantity(lines, key, line.quantity + 1))}
										plusDisabled={line.quantity >= line.max}
									/>
								</View>
							);
						})}
					</View>
				)}
				{data.items.length === 0 && lines.length === 0 && <Text style={muted}>Todavía no hay nada en la cuenta.</Text>}

				{showCancel && (
					<TouchableOpacity onPress={cancel} style={styles.cancel} accessibilityRole="button">
						<Text style={[styles.bold, { color: colors.error }]}>Cerrar sin cobrar</Text>
					</TouchableOpacity>
				)}
			</ScrollView>

			<View style={[styles.footer, { borderColor: colors.borderLight, backgroundColor: colors.surfaceLight }]}>
				<View style={styles.line}>
					<Text style={[styles.grow, styles.total, strong]}>Total</Text>
					<Text style={[styles.total, strong]}>{money(data.total)}</Text>
				</View>
				{lines.length > 0 && (
					<Text style={[styles.detail, muted]}>
						{linesCount(lines)} por enviar · {money(linesTotal(lines))}
					</Text>
				)}
				<View style={styles.buttons}>
					{showCharge && (
						<View style={styles.half}>
							<SecondaryButton title="Cobrar" onPress={() => { setChargeError(null); setSheet("charge"); }} disabled={busy} />
						</View>
					)}
					{canModify && lines.length > 0 ? (
						<View style={styles.half}>
							<PrimaryButton title="Enviar a cocina" onPress={() => void send()} loading={busy} />
						</View>
					) : (
						canModify &&
						!!onAdd && (
							<View style={styles.half}>
								<PrimaryButton title="Agregar" icon="add" onPress={onAdd} />
							</View>
						)
					)}
				</View>
			</View>

			<PassSheet
				visible={sheet === "pass"}
				account={data}
				floor={floor}
				loading={busy}
				onClose={() => setSheet(null)}
				onPass={async (waiter) => {
					if (await run("table_pass", { p_account: accountId, p_waiter: waiter }, "Mesa pasada")) setSheet(null);
				}}
			/>
			<ChargeSheet visible={sheet === "charge"} account={data} loading={charging} error={chargeError} onClose={() => setSheet(null)} onCharge={charge} />
		</View>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	center: { flex: 1, alignItems: "center", justifyContent: "center", gap: Spacing.md, padding: Spacing.lg },
	content: { padding: Spacing.md, gap: Spacing.md },
	group: { gap: Spacing.sm },
	line: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	grow: { flex: 1 },
	detail: { fontSize: FontSize.sm },
	bold: { fontWeight: FontWeight.semibold },
	total: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	cancel: { alignSelf: "center", padding: Spacing.sm },
	footer: { borderTopWidth: StyleSheet.hairlineWidth, padding: Spacing.md, gap: Spacing.sm },
	buttons: { flexDirection: "row", gap: Spacing.sm, justifyContent: "center" },
	half: { flex: 1, maxWidth: 420 },
});
