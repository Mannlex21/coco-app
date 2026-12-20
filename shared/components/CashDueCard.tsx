import { SelectionMark } from "@coco/shared/components/OptionRow";
import { useNotice } from "@coco/shared/components/StickyFooter";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import {
	BorderRadius,
	FontSize,
	FontWeight,
	Spacing,
} from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";
import { useTheme } from "@coco/shared/hooks/useTheme";

/** todo: aún no se marca como entregado · awaiting: ya marcado, falta confirmar · review: reporte abierto. */
export type CashLineState = "todo" | "awaiting" | "review";

export interface CashLine {
	id: string;
	label: string;
	amount: number;
	state: CashLineState;
}

export interface CashGroup {
	id: string;
	title: string;
	lines: CashLine[];
}

const money = (n: number) => `$${n.toFixed(2)}`;

const STATE_NOTE: Record<CashLineState, string | undefined> = {
	todo: undefined,
	awaiting: "Marcado como entregado: falta la confirmación",
	review: "En revisión por un reporte: lo resuelve el administrador",
};

interface Props {
	groups: CashGroup[];
	/** «Efectivo por entregar» / «Efectivo por recibir». */
	title: string;
	/** Texto del botón de la hoja: «Ya entregué el efectivo» / «Recibí el efectivo». */
	actionLabel: string;
	/** Qué líneas se pueden seleccionar (el resto solo informa su estado). */
	selectable: (line: CashLine) => boolean;
	/** El repartidor entrega a un solo negocio a la vez: elegir en otro grupo reemplaza la selección. */
	singleGroup?: boolean;
	/** Nota de lo que está por hacer, bajo el título de un grupo `todo` no seleccionable (opcional). */
	todoNote?: string;
	onSubmit: (ids: string[]) => Promise<void>;
}

/**
 * Resumen compacto del efectivo de repartidores independientes pendiente de rendir. Una fila neutra (sirve de tarjeta en
 * Inicio y de encabezado del Historial) que abre una hoja con el detalle por negocio / repartidor y por pedido.
 */
export const CashDueCard = ({
	groups,
	title,
	actionLabel,
	selectable,
	singleGroup,
	todoNote,
	onSubmit,
}: Props) => {
	const { colors } = useTheme();
	const accent = useRoleColor();
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [busy, setBusy] = useState(false);
	const notice = useNotice();

	const lines = useMemo(() => groups.flatMap((g) => g.lines), [groups]);
	const total = lines.reduce((sum, l) => sum + l.amount, 0);
	const review = lines.filter((l) => l.state === "review").length;
	const awaiting = lines.filter((l) => l.state === "awaiting" && !selectable(l)).length;

	// Al abrir (o cambiar los datos) se preselecciona lo que se puede hacer: todo, o el primer grupo con algo.
	useEffect(() => {
		if (!open) return;
		const base = singleGroup
			? [groups.find((g) => g.lines.some(selectable))].filter(Boolean)
			: groups;
		setSelected(
			new Set(
				(base as CashGroup[]).flatMap((g) => g.lines.filter(selectable).map((l) => l.id)),
			),
		);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, groups]);

	if (lines.length === 0) return null;

	const groupOf = (lineId: string) => groups.find((g) => g.lines.some((l) => l.id === lineId));

	const toggleLine = (line: CashLine) => {
		setSelected((prev) => {
			let next = new Set(prev);
			if (singleGroup) {
				const group = groupOf(line.id);
				// Elegir en otro grupo reemplaza la selección.
				next = new Set([...next].filter((id) => group?.lines.some((l) => l.id === id)));
			}
			if (next.has(line.id)) next.delete(line.id);
			else next.add(line.id);
			return next;
		});
	};

	const toggleGroup = (group: CashGroup) => {
		const ids = group.lines.filter(selectable).map((l) => l.id);
		const all = ids.length > 0 && ids.every((id) => selected.has(id));
		setSelected((prev) => {
			const next = singleGroup ? new Set<string>() : new Set(prev);
			for (const id of ids) {
				if (all) next.delete(id);
				else next.add(id);
			}
			return next;
		});
	};

	const selectedAmount = lines.filter((l) => selected.has(l.id)).reduce((s, l) => s + l.amount, 0);

	const submit = async () => {
		setBusy(true);
		try {
			await onSubmit([...selected]);
			setOpen(false);
		} catch (err: any) {
			notice.show("error", err?.message || "No se pudo completar. Intenta de nuevo.");
		} finally {
			setBusy(false);
		}
	};

	const summary = [
		`${lines.length} ${lines.length === 1 ? "pedido" : "pedidos"}`,
		awaiting > 0 ? `${awaiting} esperando confirmación` : null,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<>
			<TouchableOpacity
				style={[styles.row, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
				onPress={() => setOpen(true)}
				activeOpacity={0.8}
				accessibilityRole="button"
				accessibilityLabel={`${title}: ${money(total)}`}
			>
				<View style={[styles.icon, { backgroundColor: colors.inputBg }]}>
					<Ionicons name="cash-outline" size={20} color={accent} />
				</View>
				<View style={styles.flex}>
					<Text style={[styles.rowTitle, { color: colors.textPrimaryLight }]} numberOfLines={1}>
						{title} · {money(total)}
					</Text>
					<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }} numberOfLines={1}>
						{summary}
					</Text>
					{review > 0 && (
						<Text style={{ color: colors.error, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
							{review} en revisión
						</Text>
					)}
				</View>
				<Ionicons name="chevron-forward" size={18} color={colors.textSecondaryLight} />
			</TouchableOpacity>

			<AnimatedModal visible={open} onRequestClose={() => !busy && setOpen(false)} variant="sheet">
				<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
					<Text style={[styles.sheetTitle, { color: colors.textPrimaryLight }]}>{title}</Text>
					<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
						{groups.map((group) => {
							const pickable = group.lines.filter(selectable);
							const allPicked = pickable.length > 0 && pickable.every((l) => selected.has(l.id));
							return (
								<View key={group.id} style={styles.group}>
									<View style={styles.groupHead}>
										<Text
											style={[styles.groupTitle, styles.flex, { color: colors.textPrimaryLight }]}
											numberOfLines={1}
										>
											{group.title} · {money(group.lines.reduce((s, l) => s + l.amount, 0))}
										</Text>
										{pickable.length > 1 && (
											<TouchableOpacity onPress={() => toggleGroup(group)} hitSlop={8}>
												<Text style={{ color: accent, fontSize: FontSize.sm, fontWeight: FontWeight.semibold }}>
													{allPicked ? "Quitar todos" : "Todos"}
												</Text>
											</TouchableOpacity>
										)}
									</View>
									{group.lines.map((line) => {
										const canPick = selectable(line);
										const checked = selected.has(line.id);
										const note = STATE_NOTE[line.state] ?? (canPick ? undefined : todoNote);
										return (
											<TouchableOpacity
												key={line.id}
												style={[
													styles.line,
													{
														borderColor: checked ? accent : colors.borderLight,
														backgroundColor: colors.backgroundLight,
														opacity: canPick || line.state !== "todo" ? 1 : 0.6,
													},
												]}
												disabled={!canPick}
												onPress={() => toggleLine(line)}
												activeOpacity={0.8}
											>
												{canPick ? (
													<SelectionMark type="check" selected={checked} />
												) : (
													<Ionicons
														name={line.state === "review" ? "flag-outline" : "time-outline"}
														size={22}
														color={line.state === "review" ? colors.error : colors.textSecondaryLight}
													/>
												)}
												<View style={styles.flex}>
													<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md }} numberOfLines={1}>
														{line.label}
													</Text>
													{!!note && (
														<Text
															style={{
																color: line.state === "review" ? colors.error : colors.textSecondaryLight,
																fontSize: FontSize.xs,
															}}
														>
															{note}
														</Text>
													)}
												</View>
												<Text style={{ color: colors.textPrimaryLight, fontSize: FontSize.md, fontWeight: FontWeight.semibold }}>
													{money(line.amount)}
												</Text>
											</TouchableOpacity>
										);
									})}
								</View>
							);
						})}
					</ScrollView>
					{/* El monto va aquí y no en el botón: ahí no cabe. */}
					<View style={[styles.total, { borderColor: colors.borderLight }]}>
						<Text style={{ color: colors.textSecondaryLight }}>Total seleccionado</Text>
						<Text style={[styles.rowTitle, { color: colors.textPrimaryLight }]}>{money(selectedAmount)}</Text>
					</View>
					<SheetActions
						cancelTitle="Cerrar"
						onCancel={() => setOpen(false)}
						confirmTitle={actionLabel}
						onConfirm={() => (selected.size ? submit() : notice.show("error", "Elige al menos un pedido"))}
						notice={notice}
						loading={busy}
					/>
				</View>
			</AnimatedModal>
		</>
	);
};

const styles = StyleSheet.create({
	flex: { flex: 1 },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		borderWidth: StyleSheet.hairlineWidth,
		borderRadius: BorderRadius.lg,
		padding: Spacing.md,
		marginBottom: Spacing.md,
	},
	icon: {
		width: 36,
		height: 36,
		borderRadius: BorderRadius.full,
		alignItems: "center",
		justifyContent: "center",
	},
	rowTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	total: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.sm },
	sheet: {
		flexShrink: 1,
		borderTopLeftRadius: BorderRadius.xl,
		borderTopRightRadius: BorderRadius.xl,
		padding: Spacing.lg,
		gap: Spacing.sm,
	},
	sheetTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginBottom: Spacing.xs },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.md },
	group: { gap: Spacing.xs },
	groupHead: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	groupTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	line: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
		padding: Spacing.sm + 2,
	},
});
