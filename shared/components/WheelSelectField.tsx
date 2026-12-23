import { useRef, useState, type ComponentRef } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { FormSection } from "@coco/shared/components/FormHeadings";
import { SelectField } from "@coco/shared/components/SelectField";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";

const ROW = 44;
/** Renglones a la vista; el del centro es el elegido. */
const VISIBLE = 5;
const EDGE = ROW * ((VISIBLE - 1) / 2);

interface Option {
	value: string;
	label: string;
}

interface Props {
	label?: string;
	title: string;
	placeholder?: string;
	options: Option[];
	value: string | null | undefined;
	onChange: (value: string) => void;
	disabled?: boolean;
	compact?: boolean;
}

/** Selector de barril: se gira hasta dejar la opción en el centro y se confirma. Para listas ordenadas, como las horas. */
export const WheelSelectField = ({ label, title, placeholder = "Elegir", options, value, onChange, disabled, compact }: Props) => {
	const [open, setOpen] = useState(false);
	const chosen = options.find((o) => o.value === value);

	return (
		<View>
			<SelectField
				label={label}
				value={chosen?.label}
				placeholder={placeholder}
				disabled={disabled}
				compact={compact}
				onPress={() => setOpen(true)}
				accessibilityLabel={`${label ?? title}: ${chosen?.label ?? placeholder}`}
			/>
			<AnimatedModal visible={open} onRequestClose={() => setOpen(false)} variant="sheet">
				{/* Se desmonta al cerrar: cada vez abre en lo elegido. */}
				<PickerSheet
					title={title}
					options={options}
					value={value}
					onCancel={() => setOpen(false)}
					onConfirm={(v) => {
						onChange(v);
						setOpen(false);
					}}
				/>
			</AnimatedModal>
		</View>
	);
};

const PickerSheet = ({ title, options, value, onCancel, onConfirm }: Pick<Props, "title" | "options" | "value"> & { onCancel: () => void; onConfirm: (value: string) => void }) => {
	const { colors } = useTheme();
	const [draft, setDraft] = useState(value ?? options[0]?.value);

	return (
		<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
			<FormSection title={title} />
			<Wheel options={options} value={draft} onChange={setDraft} />
			<SheetActions onCancel={onCancel} confirmTitle="Listo" onConfirm={() => draft && onConfirm(draft)} />
		</View>
	);
};

/** La columna que gira. */
const Wheel = ({ options, value, onChange }: { options: Option[]; value: string | null | undefined; onChange: (value: string) => void }) => {
	const { colors } = useTheme();
	const start = Math.max(0, options.findIndex((o) => o.value === value));
	const [index, setIndex] = useState(start);
	const list = useRef<ComponentRef<typeof ScrollView>>(null);
	const placed = useRef(false);
	const goTo = (i: number, animated: boolean) => list.current?.scrollTo({ y: i * ROW, animated });
	const select = (i: number) => {
		if (i === index || !options[i]) return;
		setIndex(i);
		onChange(options[i].value);
	};

	return (
		<View style={styles.wheel}>
			<View pointerEvents="none" style={[styles.band, { backgroundColor: colors.backgroundLight, borderColor: colors.borderStrong }]} />
			<ScrollView
				ref={list}
				nestedScrollEnabled
				showsVerticalScrollIndicator={false}
				snapToInterval={ROW}
				decelerationRate="fast"
				contentContainerStyle={{ paddingVertical: EDGE }}
				scrollEventThrottle={16}
				onContentSizeChange={() => {
					if (placed.current) return;
					placed.current = true;
					goTo(start, false);
				}}
				onScroll={(e) => select(Math.min(options.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW))))}
			>
				{options.map((o, i) => (
					<TouchableOpacity
						key={o.value}
						style={styles.row}
						onPress={() => {
							select(i);
							goTo(i, true);
						}}
						accessibilityRole="button"
						accessibilityState={{ selected: i === index }}
					>
						<Text
							style={{
								fontSize: i === index ? FontSize.lg : FontSize.md,
								fontWeight: i === index ? FontWeight.bold : FontWeight.regular,
								color: i === index ? colors.textPrimaryLight : colors.textSecondaryLight,
							}}
						>
							{o.label}
						</Text>
					</TouchableOpacity>
				))}
			</ScrollView>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl },
	wheel: { height: ROW * VISIBLE },
	band: { position: "absolute", left: 0, right: 0, top: EDGE, height: ROW, borderRadius: BorderRadius.md, borderWidth: 1 },
	row: { height: ROW, alignItems: "center", justifyContent: "center" },
});
