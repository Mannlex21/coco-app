// Barra de acciones fija abajo (lineamiento §7.5): resumen (monto y contador), «⋯» y un solo botón principal.
import { useEffect, useState } from "react";
import { LayoutChangeEvent, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { BUTTON_MAX_WIDTH, PrimaryButton } from "@coco/shared/components/PrimaryButton";
import { StickyFooter, type Notice } from "@coco/shared/components/StickyFooter";
import { SecondaryButton } from "@coco/shared/components/SecondaryButton";
import { FIT_LINE, Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

export interface BarAction {
	label: string;
	onPress: () => void;
	disabled?: boolean;
	/** Cancelar, rechazar, soltar: va al final de la lista (sin rojo; el rojo queda para la confirmación). */
	negative?: boolean;
}

interface Props {
	amount?: { label: string; value: string };
	/** Cuenta regresiva hasta esta hora. */
	deadline?: Date;
	/** El siguiente paso. Sin él, las acciones se abren con «Más opciones». */
	primary?: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean };
	actions?: (BarAction | false | null | undefined)[];
	/** Avisos cortos encima del botón. */
	children?: React.ReactNode;
	/** Aviso flotante (§7.5). */
	notice?: Notice;
	onLayout?: (e: LayoutChangeEvent) => void;
	/** Dentro de una tarjeta: sin línea superior ni márgenes de barra fija. */
	embedded?: boolean;
}

const useSecondsLeft = (deadline?: Date) => {
	const at = deadline?.getTime();
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!at) return;
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [at]);
	return at ? Math.max(Math.ceil((at - now) / 1000), 0) : 0;
};

const clock = (total: number) => {
	const pad = (n: number) => String(n).padStart(2, "0");
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`;
};

/** Ancho mínimo para ver juntos monto, «Más opciones» y el botón principal; en una pantalla más chica el monto va arriba. */
const INLINE_WITH_OPTIONS = 400;

export const ActionBar = ({ amount, deadline, primary, actions = [], children, onLayout, notice, embedded }: Props) => {
	const { colors } = useTheme();
	const { width } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const seconds = useSecondsLeft(deadline);
	const [open, setOpen] = useState(false);
	const options = actions.filter((a): a is BarAction => !!a).sort((a, b) => Number(!!a.negative) - Number(!!b.negative));

	const pick = (action: BarAction) => {
		setOpen(false);
		// La hoja termina de cerrar antes de que la acción abra su propio diálogo.
		setTimeout(action.onPress, 200);
	};

	// Monto a la izquierda y botón a la derecha, si caben (con la cuenta regresiva el monto sigue arriba).
	const inline = !!amount && !!primary && seconds === 0 && (options.length === 0 || width >= INLINE_WITH_OPTIONS);
	const amountBlock = amount && (
		<View style={styles.amountInline}>
			<Text {...FIT_LINE} style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>{amount.label}</Text>
			<Text {...FIT_LINE} style={[styles.amount, { color: colors.textPrimaryLight }]}>{amount.value}</Text>
		</View>
	);

	const content = (
		<View
			onLayout={onLayout}
			style={[styles.bar, { backgroundColor: colors.backgroundLight, borderTopColor: colors.borderLight, paddingBottom: insets.bottom + Spacing.sm }, embedded && styles.embedded]}
		>
			{!inline && (!!amount || seconds > 0) && (
				<View style={styles.summary}>
					<View style={styles.flex}>
						{amount && (
							<>
								<Text {...FIT_LINE} style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs }}>{amount.label}</Text>
								<Text {...FIT_LINE} style={[styles.amount, { color: colors.textPrimaryLight }]}>{amount.value}</Text>
							</>
						)}
					</View>
					{seconds > 0 && (
						<View style={[styles.timer, { backgroundColor: colors.warningLight }]}>
							<Ionicons name="timer-outline" size={18} color={colors.warning} />
							<Text style={[styles.clock, { color: colors.textPrimaryLight }]}>{clock(seconds)}</Text>
						</View>
					)}
				</View>
			)}
			{children}
			{primary ? (
				<View style={styles.row}>
					{inline && amountBlock}
					{/* «⋯» va siempre pegado a la izquierda del botón, también cuando sobra ancho (tablet). */}
					<View style={[styles.buttons, { justifyContent: inline ? "flex-end" : "center" }]}>
						{options.length > 0 && (
							<TouchableOpacity
								style={[styles.more, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
								onPress={() => setOpen(true)}
								accessibilityRole="button"
								accessibilityLabel="Más opciones"
							>
								<Ionicons name="ellipsis-horizontal" size={24} color={colors.textPrimaryLight} />
							</TouchableOpacity>
						)}
						<View style={styles.main}>
							<PrimaryButton {...primary} />
						</View>
					</View>
				</View>
			) : (
				options.length > 0 && <SecondaryButton title="Más opciones" onPress={() => setOpen(true)} />
			)}
			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					{options.map((action) => (
						<TouchableOpacity
							key={action.label}
							style={[styles.option, { borderColor: colors.borderLight }, action.disabled && styles.disabled]}
							onPress={() => pick(action)}
							disabled={action.disabled}
							accessibilityRole="button"
						>
							<Text style={[styles.optionText, { color: colors.textPrimaryLight }]}>{action.label}</Text>
						</TouchableOpacity>
					))}
					<SecondaryButton title="Cerrar" onPress={() => setOpen(false)} />
				</View>
			</AnimatedModal>
		</View>
	);
	return notice ? (
		<StickyFooter notice={notice}>{content}</StickyFooter>
	) : (
		content
	);
};

const styles = StyleSheet.create({
	bar: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
	embedded: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0 },
	summary: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	flex: { flex: 1 },
	amount: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
	// Ancho fijo: el botón mide lo mismo con cualquier monto; el que se achica es el número.
	amountInline: { width: "30%" },
	timer: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: Spacing.sm, paddingVertical: 6, borderRadius: BorderRadius.md },
	clock: { fontWeight: FontWeight.bold, fontVariant: ["tabular-nums"] },
	row: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	buttons: { flex: 1, flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	main: { flex: 1, maxWidth: BUTTON_MAX_WIDTH },
	more: { width: 48, height: 48, borderWidth: 1, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	option: { minHeight: 48, borderWidth: 1, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md, justifyContent: "center" },
	optionText: { fontSize: FontSize.md, fontWeight: FontWeight.semibold },
	disabled: { opacity: 0.5 },
});
