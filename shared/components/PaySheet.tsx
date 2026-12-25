import { parseAmount } from "@coco/shared/utils/numberInput";
import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { CardPaymentForm, type CardForm } from "@coco/shared/components/CardPaymentModal";
import { InputField } from "@coco/shared/components/InputField";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { BottomNotice, useNotice } from "@coco/shared/components/StickyFooter";
import { Text } from "@coco/shared/components/Typography";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useFormKeys } from "@coco/shared/hooks/useFormKeys";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { StorageRepository } from "@coco/shared/infrastructure/supabase/StorageRepository";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";
import { newRequestId } from "@coco/shared/utils/uuid";

export interface Card {
	id: string;
	brand: string;
	lastFour: string;
	month: number;
	holder: string | null;
	year: number;
	/** Medio de pago de Mercado Pago (visa, master…). */
	method: string;
}

/** Los datos de una tarjeta guardada tal como los muestra el formulario de cobro. */
export const toSavedCard = (card: Card): NonNullable<CardForm["savedCard"]> => ({
	id: card.id,
	method: card.method,
	number: `•••• •••• •••• ${card.lastFour}`,
	expiry: `${String(card.month).padStart(2, "0")}/${String(card.year).slice(-2)}`,
	holder: card.holder,
});

const SPEI = "spei";
const NEW_CARD = "new";

interface Props {
	visible: boolean;
	onClose: () => void;
	businessId?: string;
	balance: number;
	/** Lo que vence en el corte, si ya hay uno. */
	dueAmount: number | null;
	/** Datos de Coco para pagar por SPEI. Sin ellos solo se puede pagar con tarjeta. */
	bank?: { name: string | null; holder: string | null; clabe: string | null };
	/** Prepara el cobro con la tarjeta elegida (null = una nueva). Lanza si no se pudo. */
	onCardForm: (card: Card | null) => Promise<CardForm>;
	/** Cobra con lo que entregó el formulario y devuelve el aviso a mostrar. */
	onCharge: (data: unknown) => Promise<Parameters<ReturnType<typeof useDialog>["showDialog"]>[0]>;
	/** El comprobante de la transferencia ya se envió. */
	onSent?: () => Promise<void>;
	/** El admin apagó la tarjeta para los adeudos: solo queda SPEI. */
	cardsOff?: boolean;
}

/** Hoja de pago: tarjeta guardada, otra tarjeta y, en los adeudos, transferencia SPEI con comprobante. */
export const PaySheet = ({
	visible,
	onClose,
	businessId,
	balance,
	dueAmount,
	bank,
	onCardForm,
	onCharge,
	onSent,
	cardsOff,
}: Props) => {
	const { colors } = useTheme();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	const insets = useSafeAreaInsets();
	const keys = useFormKeys();
	const notice = useNotice();
	const [cards, setCards] = useState<Card[] | null>(null);
	const [choice, setChoice] = useState<string | null>(null);
	const [transfer, setTransfer] = useState(false);
	const [amount, setAmount] = useState("");
	const [amountError, setAmountError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [form, setForm] = useState<CardForm | null>(null);

	useEffect(() => {
		if (!visible) return;
		setChoice(null);
		setTransfer(false);
		setAmount("");
		setAmountError(null);
		setCards(null);
		setForm(null);
		if (cardsOff) return setCards([]);
		let current = true;
		// Si las tarjetas no se pueden consultar, igual se puede pagar con otra o por transferencia.
		supabase.functions.invoke("mp-cards", { body: { action: "list" } }).then(({ data }) => {
			if (current) setCards(data?.cards ?? []);
		});
		return () => {
			current = false;
		};
	}, [visible, supabase, cardsOff]);

	const next = async () => {
		if (!choice) return notice.show("error", "Elige cómo quieres pagar");
		if (choice === SPEI) return setTransfer(true);
		setBusy(true);
		try {
			setForm(await onCardForm(cards?.find((c) => c.id === choice) ?? null));
		} catch (error: any) {
			notice.show("error", error?.message ?? "No se pudo abrir el pago.");
		} finally {
			setBusy(false);
		}
	};

	const send = async () => {
		const value = parseAmount(amount);
		if (!(value > 0)) {
			setAmountError("Escribe cuánto transferiste");
			return notice.show("error", "Escribe cuánto transferiste");
		}
		const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7 });
		if (picked.canceled) return;
		setBusy(true);
		try {
			const owner = businessId ?? (await supabase.auth.getUser()).data.user?.id;
			if (!owner) throw new Error("Vuelve a iniciar sesión.");
			const upload = await new StorageRepository(supabase).uploadPrivateImage(
				picked.assets[0].uri,
				businessId ? "merchants" : "drivers",
				owner,
				["fees", newRequestId()],
			);
			if (!upload.url) throw new Error(upload.error ?? "No se pudo subir la imagen.");
			const { error } = await supabase.rpc("submit_payment_receipt", {
				p_amount: value,
				p_image_path: upload.url,
				...(businessId ? { p_business: businessId } : null),
			});
			if (error) throw new Error(error.message);
			onClose();
			await onSent?.();
			showDialog({ title: "Comprobante enviado", message: "Lo revisaremos y te avisamos.", intent: "success" });
		} catch (error: any) {
			notice.show("error", error?.message ?? "No se pudo enviar. Inténtalo de nuevo.");
		} finally {
			setBusy(false);
		}
	};

	const charge = async (data: unknown) => {
		setBusy(true);
		try {
			const result = await onCharge(data);
			onClose();
			showDialog(result);
		} finally {
			setBusy(false);
		}
	};
	// Mientras se envía no se puede cerrar: el resultado se perdería de vista.
	const close = () => {
		if (!busy) onClose();
	};
	// El botón «atrás» del teléfono regresa un paso antes de cerrar.
	const back = () => {
		if (busy) return;
		if (form) setForm(null);
		else if (transfer) setTransfer(false);
		else onClose();
	};

	const muted = { color: colors.textSecondaryLight, fontSize: FontSize.sm };
	const strong = { color: colors.textPrimaryLight, fontWeight: FontWeight.bold };
	const option = (id: string, label: string, hint: string) => (
		<OptionRow
			key={id}
			type="radio"
			selected={choice === id}
			label={label}
			hint={hint}
			onPress={() => setChoice(id)}
		/>
	);

	return (
		<AnimatedModal visible={visible} onRequestClose={back} variant="sheet" dismissOnBackdrop={!form}>
			{form ? (
				<CardPaymentForm form={form} onSubmit={charge} onClose={close} onBack={back} />
			) : (
				<View
					style={[
						styles.sheet,
						{ backgroundColor: colors.surfaceLight, paddingBottom: insets.bottom + Spacing.md },
					]}
				>
					<FormSection title={transfer ? "Transferencia SPEI" : `Pagar $${balance.toFixed(2)}`} />
					<ScrollView
						style={styles.body}
						contentContainerStyle={styles.list}
						keyboardShouldPersistTaps="handled"
					>
						{transfer ? (
							<>
								<View style={[styles.bank, { borderColor: colors.borderLight }]}>
									<Text style={muted}>Transfiere a</Text>
									<Text style={strong}>{bank?.holder}</Text>
									<Text style={muted}>{bank?.name}</Text>
									<Text style={strong} selectable>
										{bank?.clabe}
									</Text>
								</View>
								<InputField
									money
									label="Monto que transferiste (MXN)"
									placeholder={String(dueAmount ?? balance)}
									value={amount}
									keyboardType="numeric"
									maxLength={9}
									onChangeText={(v) => {
										setAmount(v.replace(/[^0-9.,]/g, ""));
										setAmountError(null);
									}}
									error={amountError}
									editable={!busy}
									showLabel
									{...keys.last(0)}
								/>
							</>
						) : (
							<>
								{!cards && <Text style={muted}>Cargando...</Text>}
								{cards?.map((c) =>
									option(
										c.id,
										`${c.brand} •••• ${c.lastFour}`,
										`Vence ${String(c.month).padStart(2, "0")}/${String(c.year).slice(-2)}`,
									),
								)}
								{!cardsOff && option(NEW_CARD, "Otra tarjeta", "Crédito o débito, en un solo pago")}
								{/* Sin CLABE de Coco capturada no hay a dónde transferir. */}
								{!!bank?.clabe &&
									option(SPEI, "Transferencia SPEI", "Subes tu comprobante y lo revisamos")}
							</>
						)}
					</ScrollView>
					<BottomNotice notice={notice} />
					<SheetActions
						cancelTitle={transfer ? "Regresar" : "Cancelar"}
						onCancel={() => !busy && (transfer ? setTransfer(false) : onClose())}
						confirmTitle={transfer ? "Subir comprobante" : "Continuar"}
						onConfirm={transfer ? send : next}
						loading={busy}
					/>
				</View>
			)}
		</AnimatedModal>
	);
};

const styles = StyleSheet.create({
	sheet: {
		flexShrink: 1,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	body: { flexGrow: 0, flexShrink: 1 },
	list: { gap: Spacing.sm },
	bank: { borderWidth: 1, borderRadius: BorderRadius.lg, padding: Spacing.md, gap: 2 },
});
