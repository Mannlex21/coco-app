// Las hojas de la mesa: abrirla, pasarla a otra persona y cobrarla (diseno/comanda/13-mesas).
import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import { NumberStepper } from "@coco/shared/components/NumberStepper";
import { OptionRow } from "@coco/shared/components/OptionRow";
import { SegmentedChoice } from "@coco/shared/components/SegmentedChoice";
import { SheetActions } from "@coco/shared/components/SheetActions";
import { Text } from "@coco/shared/components/Typography";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { change, money, type Account, type Floor } from "@coco/shared/tables/logic";
import { parseAmount } from "@coco/shared/utils/numberInput";

export const Sheet = ({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) => {
	const { colors } = useTheme();
	return (
		<AnimatedModal visible={visible} onRequestClose={onClose} variant="sheet">
			<View style={[styles.sheet, { backgroundColor: colors.surfaceLight }]}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]}>{title}</Text>
				{children}
			</View>
		</AnimatedModal>
	);
};

const waiterName = (floor: Floor, id: string | null) => {
	const name = floor.waiters.find((w) => w.id === id)?.name ?? "Sin responsable";
	return id === floor.me ? `${name} (tú)` : name;
};

const WaiterList = ({ floor, value, onChange }: { floor: Floor; value: string | null; onChange: (id: string) => void }) => (
	<View style={styles.list}>
		{floor.waiters.map((w) => (
			<OptionRow key={w.id} type="radio" label={waiterName(floor, w.id)} selected={value === w.id} onPress={() => onChange(w.id)} />
		))}
	</View>
);

interface OpenProps {
	number: number | null;
	floor: Floor;
	loading: boolean;
	onClose: () => void;
	onOpen: (people: number, waiter: string) => void;
}

export const OpenTableSheet = ({ number, ...props }: OpenProps) => (
	<Sheet visible={number !== null} title={`Abrir Mesa ${number ?? ""}`} onClose={props.onClose}>
		{number !== null && <OpenForm {...props} />}
	</Sheet>
);

const OpenForm = ({ floor, loading, onClose, onOpen }: Omit<OpenProps, "number">) => {
	const { colors } = useTheme();
	const [people, setPeople] = useState(2);
	const [waiter, setWaiter] = useState(floor.me);
	const [changing, setChanging] = useState(false);
	return (
		<>
			<ScrollView style={styles.body}>
				<NumberStepper label="Personas" value={people} min={1} max={50} onChange={setPeople} style={styles.noMargin} />
				<View style={styles.responsible}>
					<Text style={[styles.grow, { color: colors.textPrimaryLight }]}>
						Responsable: <Text style={styles.strong}>{waiterName(floor, waiter)}</Text>
					</Text>
					{floor.waiters.length > 1 && (
						<TouchableOpacity onPress={() => setChanging(!changing)} hitSlop={12} accessibilityRole="button">
							<Text style={[styles.strong, { color: colors.businessBg }]}>Cambiar</Text>
						</TouchableOpacity>
					)}
				</View>
				{changing && <WaiterList floor={floor} value={waiter} onChange={setWaiter} />}
			</ScrollView>
			<SheetActions onCancel={onClose} confirmTitle="Abrir mesa" onConfirm={() => onOpen(people, waiter)} loading={loading} />
		</>
	);
};

interface PassProps {
	visible: boolean;
	account: Account;
	floor: Floor;
	loading: boolean;
	onClose: () => void;
	onPass: (waiter: string) => void;
}

export const PassSheet = ({ visible, account, onClose, ...props }: PassProps) => (
	<Sheet visible={visible} title={`Pasar la Mesa ${account.number}`} onClose={onClose}>
		{visible && <PassForm account={account} onClose={onClose} {...props} />}
	</Sheet>
);

const PassForm = ({ account, floor, loading, onClose, onPass }: Omit<PassProps, "visible">) => {
	const [waiter, setWaiter] = useState(account.waiter_id);
	return (
		<>
			<ScrollView style={styles.body}>
				<WaiterList floor={floor} value={waiter} onChange={setWaiter} />
			</ScrollView>
			<SheetActions
				onCancel={onClose}
				confirmTitle="Pasar mesa"
				onConfirm={() => waiter && onPass(waiter)}
				disabled={!waiter || waiter === account.waiter_id}
				loading={loading}
			/>
		</>
	);
};

interface ChargeProps {
	visible: boolean;
	account: Account;
	loading: boolean;
	error: string | null;
	onClose: () => void;
	onCharge: (method: "cash" | "terminal", received: number | null) => void;
}

export const ChargeSheet = ({ visible, account, onClose, ...props }: ChargeProps) => (
	<Sheet visible={visible} title={`Cobrar · Mesa ${account.number}`} onClose={onClose}>
		{visible && <ChargeForm account={account} onClose={onClose} {...props} />}
	</Sheet>
);

const ChargeForm = ({ account, loading, error, onClose, onCharge }: Omit<ChargeProps, "visible">) => {
	const { colors } = useTheme();
	const [method, setMethod] = useState<"cash" | "terminal">("cash");
	const [received, setReceived] = useState("");
	const amount = parseAmount(received) ?? NaN;
	const back = change(account.total, amount);
	const items = account.items.filter((i) => i.state !== "client");
	const pending = account.items.length - items.length;
	const strong = { color: colors.textPrimaryLight };
	return (
		<>
			<ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">
				{items.map((i) => (
					<View key={i.id} style={styles.line}>
						<Text style={[styles.grow, strong]}>
							{i.quantity}× {i.name}
						</Text>
						<Text style={strong}>{money(i.quantity * i.unit_price)}</Text>
					</View>
				))}
				<View style={[styles.line, styles.totalLine, { borderColor: colors.borderLight }]}>
					<Text style={[styles.grow, styles.total, strong]}>Total</Text>
					<Text style={[styles.total, strong]}>{money(account.total)}</Text>
				</View>
				{pending > 0 && <Text style={{ color: colors.warning }}>Lo pedido por QR sin confirmar no se cobra y se descarta.</Text>}
				<SegmentedChoice
					label="Pago"
					value={method}
					options={[
						{ value: "cash", label: "Efectivo" },
						{ value: "terminal", label: "Terminal" },
					]}
					onChange={(value) => setMethod(value as "cash" | "terminal")}
				/>
				{method === "cash" ? (
					<>
						<InputField label="Recibe" showLabel money value={received} onChangeText={setReceived} placeholder={String(account.total)} flush />
						<Text style={[styles.total, strong]}>Cambio: {back === null ? "—" : money(back)}</Text>
					</>
				) : (
					<Text style={{ color: colors.textSecondaryLight }}>Cobra en la terminal de tu negocio y márcala como pagada. Coco no procesa este pago.</Text>
				)}
			</ScrollView>
			{!!error && <Text style={{ color: colors.error }}>{error}</Text>}
			<SheetActions
				onCancel={onClose}
				confirmTitle="Marcar pagada"
				onConfirm={() => onCharge(method, method === "cash" ? amount : null)}
				disabled={method === "cash" && back === null}
				loading={loading}
			/>
		</>
	);
};

const styles = StyleSheet.create({
	sheet: { flexShrink: 1, borderTopLeftRadius: BorderRadius.xl, borderTopRightRadius: BorderRadius.xl, padding: Spacing.lg, gap: Spacing.sm },
	title: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	body: { flexGrow: 0, flexShrink: 1 },
	bodyContent: { gap: Spacing.sm },
	noMargin: { marginTop: 0 },
	responsible: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.md },
	list: { gap: Spacing.sm },
	grow: { flex: 1 },
	strong: { fontWeight: FontWeight.semibold },
	line: { flexDirection: "row", gap: Spacing.sm },
	totalLine: { borderTopWidth: 1, paddingTop: Spacing.sm },
	total: { fontSize: FontSize.lg, fontWeight: FontWeight.bold },
});
