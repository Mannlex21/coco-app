import { useMemo, useState } from "react";
import {
	ScrollView,
	StyleSheet,
	TouchableOpacity,
	View,
	useWindowDimensions,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { BorderRadius, FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { type CartItem } from "@coco/shared/hooks/useAppStore";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { InputField } from "@coco/shared/components/InputField";
import type { CatalogProduct } from "@/hooks/useBusinessCatalog";
import { toCartItem } from "@/utils/cartItem";
import { formatMoney } from "@/utils/orderUi";

interface Props {
	product: CatalogProduct | null;
	onClose: () => void;
	onAdd: (item: CartItem) => void;
}

/** Hoja para elegir extras, nota y cantidad de un producto (los servicios solo piden cantidad). */
export const ProductSheet = ({ product, onClose, onAdd }: Props) => (
	<AnimatedModal visible={!!product} onRequestClose={onClose} variant="sheet">
		{/* AnimatedModal desmonta sus hijos al cerrarse: la selección se reinicia sola. */}
		{product && <Sheet product={product} onClose={onClose} onAdd={onAdd} />}
	</AnimatedModal>
);

const Sheet = ({ product, onClose, onAdd }: { product: CatalogProduct; onClose: () => void; onAdd: (i: CartItem) => void }) => {
	const { colors } = useTheme();
	// Crece con su contenido hasta este alto; solo entonces se desplaza por dentro.
	const maxSheetHeight = useWindowDimensions().height * 0.92;
	const isService = product.kind === "service";
	const [picked, setPicked] = useState<Record<string, string[]>>({});
	const [quantity, setQuantity] = useState(1);
	// 99 es el tope de la plataforma cuando el negocio no fija uno; el inventario también limita.
	const maxQty = Math.min(product.maxPerOrder ?? 99, product.stock ?? 99);

	const toggle = (groupId: string, optionId: string, max: number) =>
		setPicked((prev) => {
			const current = prev[groupId] ?? [];
			if (current.includes(optionId)) return { ...prev, [groupId]: current.filter((id) => id !== optionId) };
			// Con máximo 1 la opción se comporta como radio.
			if (max === 1) return { ...prev, [groupId]: [optionId] };
			if (current.length >= max) return prev;
			return { ...prev, [groupId]: [...current, optionId] };
		});

	const modifiers = useMemo(
		() =>
			product.groups.flatMap((g) =>
				g.choices
					.filter((c) => (picked[g.id] ?? []).includes(c.id))
					.map((c) => ({ name: c.name, price: c.extraPrice ?? 0 })),
			),
		[product.groups, picked],
	);

	const missing = product.groups.find((g) => (picked[g.id]?.length ?? 0) < g.minSelectable);
	const unit = product.price + modifiers.reduce((s, m) => s + m.price, 0);

	const add = () => onAdd(toCartItem(product, quantity, modifiers));

	return (
		<View style={[styles.sheet, { maxHeight: maxSheetHeight, backgroundColor: colors.surfaceLight }]}>
			<View style={styles.titleRow}>
				<Text style={[styles.title, { color: colors.textPrimaryLight }]} numberOfLines={2}>
					{product.name}
				</Text>
				<TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Cerrar">
					<Ionicons name="close" size={24} color={colors.textSecondaryLight} />
				</TouchableOpacity>
			</View>
			{!!product.description && (
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.sm }}>{product.description}</Text>
			)}
			<ScrollView style={{ flexShrink: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingVertical: Spacing.sm }}>
				{product.groups.map((g) => (
					<View key={g.id} style={{ gap: Spacing.xs }}>
						<Text style={[styles.groupTitle, { color: colors.textPrimaryLight }]}>
							{g.name}
							<Text style={{ color: colors.textSecondaryLight, fontWeight: FontWeight.regular }}>
								{g.minSelectable > 0 ? " · Obligatorio" : " · Opcional"}
								{g.maxSelectable > 1 ? ` · hasta ${g.maxSelectable}` : ""}
							</Text>
						</Text>
						{g.choices.map((c) => {
							const on = (picked[g.id] ?? []).includes(c.id);
							return (
								<TouchableOpacity
									key={c.id}
									style={[styles.option, { borderColor: on ? colors.clientBg : colors.borderLight }]}
									onPress={() => toggle(g.id, c.id, g.maxSelectable)}
									activeOpacity={0.7}
								>
									<Ionicons
										name={on ? "checkmark-circle" : "ellipse-outline"}
										size={22}
										color={on ? colors.clientBg : colors.textSecondaryLight}
									/>
									<Text style={[styles.optionName, { color: colors.textPrimaryLight }]}>{c.name}</Text>
									{!!c.extraPrice && (
										<Text style={{ color: colors.textSecondaryLight }}>+{formatMoney(c.extraPrice)}</Text>
									)}
								</TouchableOpacity>
							);
						})}
					</View>
				))}
			</ScrollView>

			{product.maxPerOrder != null && (
				<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.xs, textAlign: "center" }}>
					Máximo {product.maxPerOrder} por pedido
				</Text>
			)}
			{missing && (
				<Text style={{ color: colors.warning, fontSize: FontSize.xs, textAlign: "center" }}>
					Elige una opción en «{missing.name}»
				</Text>
			)}
			{/* Una sola fila compacta: cantidad y agregar. Para salir está la X y tocar fuera de la hoja. */}
			<View style={styles.footer}>
				<View style={[styles.stepper, { backgroundColor: colors.inputBg }]}>
					<TouchableOpacity onPress={() => setQuantity((q) => Math.max(1, q - 1))} style={styles.stepBtn} hitSlop={6}>
						<Ionicons name="remove" size={20} color={colors.textPrimaryLight} />
					</TouchableOpacity>
					<Text style={[styles.qty, { color: colors.textPrimaryLight }]}>{quantity}</Text>
					<TouchableOpacity
						onPress={() => setQuantity((q) => Math.min(maxQty, q + 1))}
						style={styles.stepBtn}
						disabled={quantity >= maxQty}
						hitSlop={6}
					>
						<Ionicons name="add" size={20} color={quantity >= maxQty ? colors.borderLight : colors.textPrimaryLight} />
					</TouchableOpacity>
				</View>
				<TouchableOpacity
					style={[styles.addBtn, { backgroundColor: colors.clientBg }, !!missing && { opacity: 0.5 }]}
					onPress={add}
					disabled={!!missing}
					activeOpacity={0.8}
				>
					<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold }}>
						Agregar · {formatMoney(unit * quantity)}
					</Text>
				</TouchableOpacity>
			</View>
		</View>
	);
};

const styles = StyleSheet.create({
	sheet: { padding: Spacing.lg, gap: Spacing.sm, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
	titleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: Spacing.sm },
	title: { flex: 1, fontSize: FontSize.lg, fontWeight: FontWeight.bold },
	groupTitle: { fontSize: FontSize.md, fontWeight: FontWeight.bold },
	option: {
		flexDirection: "row",
		alignItems: "center",
		gap: Spacing.sm,
		padding: Spacing.sm,
		borderWidth: 1,
		borderRadius: BorderRadius.md,
	},
	optionName: { flex: 1, fontSize: FontSize.md },
	footer: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
	stepper: { flexDirection: "row", alignItems: "center", gap: Spacing.xs, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.xs },
	addBtn: { flex: 1, height: 44, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
	stepBtn: { padding: Spacing.xs },
	qty: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, minWidth: 24, textAlign: "center" },
});
