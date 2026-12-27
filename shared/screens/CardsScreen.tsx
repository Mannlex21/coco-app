import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BankAccountSection } from "@coco/shared/components/BankAccountSection";
import { AcceptCardSwitch } from "@coco/shared/components/AcceptCardSwitch";
import { CardPaymentModal, type CardForm } from "@coco/shared/components/CardPaymentModal";
import { useTabBarBottom } from "@coco/shared/components/FloatingTabBar";
import { PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { FloatingSaveButton, useSaveButtonClearance } from "@coco/shared/components/FloatingSaveButton";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { ScreenHeader } from "@coco/shared/components/ScreenHeader";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useRoute } from "@react-navigation/native";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useDialog } from "@coco/shared/providers/DialogContext";
import { useSupabaseContext } from "@coco/shared/providers/SupabaseContext";

interface Card {
	id: string;
	brand: string;
	lastFour: string;
	month: number;
	year: number;
}

interface Wallet {
	publicKey: string;
	email: string;
	cards: Card[];
}

/** Perfil → Mis tarjetas (cliente, negocio y repartidor). Las tarjetas las guarda Mercado Pago. */
export const CardsScreen = ({ navigation }: any) => {
	const { colors } = useTheme();
	const bottomInset = useTabBarBottom();
	const tablet = useIsTablet();
	const clearance = useSaveButtonClearance();
	const supabase = useSupabaseContext();
	const { showDialog } = useDialog();
	// El negocio además registra aquí la cuenta donde le transfieren.
	const activeId = useAppStore((s) => (s.appRole === "business" ? s.activeBusiness?.id : undefined));
	const { params } = useRoute<any>();
	const businessId: string | undefined = params?.businessId ?? activeId;
	const isDriver = useAppStore((s) => s.appRole === "driver");
	const hasBank = isDriver || !!businessId;
	const [wallet, setWallet] = useState<Wallet | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [form, setForm] = useState<CardForm | null>(null);

	const call = useCallback(
		async (body: Record<string, unknown>) => {
			const { data, error: failure } = await supabase.functions.invoke("mp-cards", { body });
			if (failure) {
				const detail = await failure.context?.json?.().catch(() => null);
				throw new Error(detail?.error ?? "Revisa tu conexión e inténtalo de nuevo.");
			}
			return data;
		},
		[supabase],
	);

	const load = useCallback(async () => {
		setError(null);
		try {
			setWallet(await call({ action: "list" }));
		} catch (e: any) {
			setError(e.message);
		}
	}, [call]);

	useEffect(() => {
		load();
	}, [load]);

	const add = () =>
		wallet &&
		setForm({
			title: "Agregar tarjeta",
			publicKey: wallet.publicKey,
		});

	const save = async (data: any) => {
		await call({ action: "add", token: data.token });
		setForm(null);
		await load();
	};

	const remove = (card: Card) =>
		showDialog({
			title: "Quitar tarjeta",
			message: `¿Quitar ${card.brand} terminada en ${card.lastFour}?`,
			type: "options",
			confirmText: "Quitar",
			cancelText: "Cancelar",
			intent: "error",
			onConfirm: async () => {
				try {
					await call({ action: "delete", cardId: card.id });
					await load();
				} catch (e: any) {
					showDialog({ title: "No se pudo quitar", message: e.message, intent: "error" });
				}
			},
		});

	const muted = { color: colors.textSecondaryLight };

	return (
		<View style={{ flex: 1, backgroundColor: colors.backgroundLight }}>
			<ScreenHeader
				title={hasBank ? "Tarjetas y cuenta bancaria" : "Mis tarjetas"}
				onBack={() => navigation.goBack()}
				fontSizeTitle={FontSize.xl}
			/>
			<ScrollView contentContainerStyle={[styles.content, tablet && { paddingBottom: clearance }]} showsVerticalScrollIndicator={false}>
				{error ? (
					<>
						<Text style={muted}>{error}</Text>
						{!tablet && <PrimaryButton title="Reintentar" onPress={load} />}
					</>
				) : !wallet ? (
					<ActivityIndicator color={colors.textSecondaryLight} />
				) : (
					<>
						<Text style={muted}>
							{wallet.cards.length === 0
								? "Aún no tienes tarjetas guardadas."
								: "Al pagar con una de ellas solo escribes el código de seguridad."}
						</Text>
						{wallet.cards.map((card) => (
							<View
								key={card.id}
								style={[
									styles.card,
									{ backgroundColor: colors.surfaceLight, borderColor: colors.borderLight },
								]}
							>
								<Ionicons name="card-outline" size={24} color={colors.textSecondaryLight} />
								<View style={styles.info}>
									<Text style={[styles.name, { color: colors.textPrimaryLight }]}>
										{card.brand} •••• {card.lastFour}
									</Text>
									<Text style={muted}>
										Vence {String(card.month).padStart(2, "0")}/{String(card.year).slice(-2)}
									</Text>
								</View>
								<Pressable
									onPress={() => remove(card)}
									hitSlop={12}
									accessibilityRole="button"
									accessibilityLabel={`Quitar tarjeta terminada en ${card.lastFour}`}
								>
									<Ionicons name="trash-outline" size={22} color={colors.textSecondaryLight} />
								</Pressable>
							</View>
						))}
						<Text style={muted}>Tus datos los guarda Mercado Pago; Coco no los almacena.</Text>
					</>
				)}
				{hasBank && <BankAccountSection businessId={businessId} />}
				{hasBank && <AcceptCardSwitch businessId={businessId} />}
			</ScrollView>
			{tablet ? (
				<FloatingSaveButton title={error ? "Reintentar" : "Agregar tarjeta"} onPress={error ? load : add} disabled={!error && !wallet} />
			) : (
				<View style={[styles.footer, { paddingBottom: Math.max(bottomInset, Spacing.md) }]}>
					<PrimaryButton title="Agregar tarjeta" onPress={add} disabled={!wallet} />
				</View>
			)}
			<CardPaymentModal form={form} onClose={() => setForm(null)} onSubmit={save} />
		</View>
	);
};

const styles = StyleSheet.create({
	content: { padding: Spacing.md, gap: Spacing.sm },
	card: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.md,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.md,
	},
	info: { flex: 1 },
	name: { fontWeight: FontWeight.bold },
	footer: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
});
