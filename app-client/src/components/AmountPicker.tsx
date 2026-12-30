import { StyleSheet, View } from "react-native";
import { Chip } from "@coco/shared/components/Chip";
import { InputField } from "@coco/shared/components/InputField";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { amountChips, amountInput, amountLabel, priceFactor, roundMoney } from "@coco/shared/core/productOptions";
import type { SaleUnit } from "@coco/shared/core/entities/Product";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { decimalInput, parseAmount } from "@coco/shared/utils/numberInput";
import { formatMoney } from "@/utils/orderUi";

/** Lo que el cliente tecleó: una cantidad o un dinero. */
export interface AmountEntry {
	money: boolean;
	text: string;
}

const UNIT_NAME = { kg: "kilo", l: "litro", m: "metro" };

interface Props {
	unit: Exclude<SaleUnit, "piece">;
	step: number;
	/** null hasta que teclea algo: se muestra la cantidad que ya trae la línea. */
	entry: AmountEntry | null;
	onEntry: (entry: AmountEntry) => void;
	/** Pasos que resultan de lo tecleado. */
	steps: number;
	maxSteps: number;
	total: (steps: number) => number;
}

/** Cuánto quiere de un producto por peso o medida: en gramos, litros, metros… o en dinero. */
export const AmountPicker = ({ unit, step, entry, onEntry, steps, maxSteps, total }: Props) => {
	const { colors } = useTheme();
	const { factor, suffix, byMoney } = amountInput(unit, step);
	const money = !!entry?.money;
	const inUnits = (n: number) => String(roundMoney(n * step * factor));
	const text = entry?.text ?? inUnits(steps);
	const typed = (money ? parseAmount(text) : Number(text)) || 0;
	const price = total(steps);

	let note = "";
	if (typed > 0 && steps === 0) note = `Lo mínimo son ${amountLabel(unit, step)} (${formatMoney(total(1))})`;
	else if (steps > maxSteps || (money && steps === maxSteps && typed > price)) note = `Máximo ${amountLabel(unit, maxSteps * step)} por pedido`;
	else if (typed > 0 && (money ? Math.round(typed * 100) !== Math.round(price * 100) : Math.abs(typed - steps * step * factor) > 1e-6))
		note = `Ajustado a pasos de ${amountLabel(unit, step)}`;

	return (
		<View style={styles.box}>
			{priceFactor(unit, step) !== 1 && (
				<Text style={{ color: colors.textSecondaryLight }}>
					{formatMoney(total(1) / step)} por {UNIT_NAME[unit]}
				</Text>
			)}
			{byMoney && (
				<SegmentedChoice
					value={money ? "money" : "amount"}
					options={[
						{ value: "amount", label: "Cantidad" },
						{ value: "money", label: "Dinero" },
					]}
					onChange={(mode) => {
						if ((mode === "money") === money) return;
						onEntry({ money: mode === "money", text: steps ? (mode === "money" ? String(roundMoney(price)) : inUnits(steps)) : "" });
					}}
				/>
			)}
			<InputField
				flush
				money={money}
				value={text}
				onChangeText={(t) => onEntry({ money, text: money ? t : decimalInput(t, 5, factor > 1 ? 0 : 2) })}
				keyboardType="decimal-pad"
				selectTextOnFocus
				accessibilityLabel={money ? "Cuánto dinero" : `Cantidad en ${suffix}`}
				right={money ? undefined : <Text style={[styles.suffix, { color: colors.textPrimaryLight }]}>{suffix}</Text>}
			/>
			<View style={styles.chips}>
				{(money ? [50, 100, 200] : amountChips(unit, step)).map((v) => (
					<Chip
						key={v}
						label={money ? `$${v}` : amountLabel(unit, v / factor)}
						active={typed === v}
						onPress={() => onEntry({ money, text: String(v) })}
						style={styles.chip}
					/>
				))}
			</View>
			<View style={[styles.result, { backgroundColor: colors.inputBg }]} accessibilityLiveRegion="polite">
				{steps > 0 && (
					<Text style={[styles.total, { color: colors.textPrimaryLight }]}>
						{amountLabel(unit, steps * step)} · {formatMoney(price)}
					</Text>
				)}
				{!!note && <Text style={{ color: colors.warning, fontSize: FontSize.sm, textAlign: "center" }}>{note}</Text>}
				{steps === 0 && !note && <Text style={{ color: colors.textSecondaryLight }}>Escribe cuánto quieres</Text>}
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	box: { gap: Spacing.sm },
	suffix: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	chips: { flexDirection: "row", gap: Spacing.sm },
	chip: { flex: 1 },
	result: { alignItems: "center", padding: Spacing.md, borderRadius: BorderRadius.md, gap: Spacing.xs },
	total: { fontSize: FontSize.xl, fontWeight: FontWeight.bold },
});
