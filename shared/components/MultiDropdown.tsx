import React, { useMemo, useState } from "react";
import { FlatList, StyleSheet, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Text } from "@coco/shared/components/Typography";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";
import { BorderRadius, FontSize, FontWeight, Shadow, Spacing } from "@coco/shared/config/theme";
import { useRoleColor } from "@coco/shared/hooks/useRoleColor";

interface Option {
	label: string;
	value: string;
}

interface Props {
	placeholder?: string;
	options: Option[];
	/** Valores elegidos. */
	values: string[];
	onChange: (values: string[]) => void;
	/** Texto de la opción que marca o desmarca todas a la vez. */
	allLabel?: string;
	colors: any;
}

/**
 * Lista desplegable de selección múltiple: una o varias opciones, o todas con un toque. Misma forma que `CustomDropdown`
 * (botón + diálogo con buscador); el diálogo se queda abierto para marcar varias y se cierra con «Listo».
 */
export const MultiDropdown = ({ placeholder = "Selecciona una o varias", options, values, onChange, allLabel = "Todas", colors }: Props) => {
	const accent = useRoleColor();
	const { height: windowHeight } = useWindowDimensions();
	const [isOpen, setIsOpen] = useState(false);
	const [query, setQuery] = useState("");

	const selected = useMemo(() => new Set(values), [values]);
	const allSelected = options.length > 0 && options.every((o) => selected.has(o.value));
	const filtered = useMemo(() => {
		const q = query.trim().toLowerCase();
		return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
	}, [query, options]);

	const summary = (() => {
		if (values.length === 0) return null;
		if (allSelected && options.length > 1) return `${allLabel} (${options.length})`;
		const labels = options.filter((o) => selected.has(o.value)).map((o) => o.label);
		return labels.length === 1 ? labels[0] : `${labels[0]} y ${labels.length - 1} más`;
	})();

	const toggle = (value: string) =>
		onChange(selected.has(value) ? values.filter((v) => v !== value) : [...values, value]);
	const toggleAll = () => onChange(allSelected ? [] : options.map((o) => o.value));
	const close = () => {
		setIsOpen(false);
		setQuery("");
	};

	const row = (label: string, checked: boolean, onPress: () => void, bold = false, key?: string) => (
		<TouchableOpacity
			key={key}
			style={[styles.optionItem, checked && { backgroundColor: colors.inputBg }]}
			onPress={onPress}
			accessibilityRole="checkbox"
			accessibilityState={{ checked }}
		>
			<MaterialIcons
				name={checked ? "check-box" : "check-box-outline-blank"}
				size={22}
				color={checked ? accent : colors.textSecondaryLight}
			/>
			<Text style={[styles.optionText, { color: colors.textPrimaryLight, fontWeight: bold || checked ? FontWeight.semibold : FontWeight.regular }]}>
				{label}
			</Text>
		</TouchableOpacity>
	);

	return (
		<View style={styles.container}>
			<TouchableOpacity
				style={[styles.button, { backgroundColor: colors.surfaceLight, borderColor: colors.borderLight }]}
				onPress={() => setIsOpen(true)}
				activeOpacity={0.7}
			>
				<Text style={[styles.selectedText, { color: summary ? colors.textPrimaryLight : colors.textSecondaryLight }]} numberOfLines={1}>
					{summary ?? placeholder}
				</Text>
				<MaterialIcons name="arrow-drop-down" size={24} color={colors.textSecondaryLight} />
			</TouchableOpacity>

			<AnimatedModal visible={isOpen} onRequestClose={close} variant="center" backdropOpacity={0.6}>
				<View style={[styles.modalContent, { maxHeight: windowHeight * 0.7, backgroundColor: colors.surfaceLight }, Shadow.md]}>
					<View style={[styles.header, { borderBottomColor: colors.borderLight }]}>
						<Text style={[styles.headerTitle, { color: colors.textPrimaryLight }]}>{placeholder}</Text>
						<TouchableOpacity onPress={close} accessibilityLabel="Cerrar">
							<MaterialIcons name="close" size={22} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					</View>
					{options.length > 8 && (
						<View style={styles.searchWrapper}>
							<SearchInput placeholder="Buscar..." value={query} onChangeText={setQuery} colors={colors} />
						</View>
					)}
					{options.length > 1 && !query.trim() && row(`${allLabel} (${options.length})`, allSelected, toggleAll, true)}
					<FlatList
						data={filtered}
						keyExtractor={(o) => o.value}
						style={styles.list}
						keyboardShouldPersistTaps="handled"
						renderItem={({ item }) => row(item.label, selected.has(item.value), () => toggle(item.value))}
						ListEmptyComponent={
							<View style={styles.empty}>
								<Text style={{ color: colors.textSecondaryLight, fontSize: FontSize.md }}>No se encontraron resultados</Text>
							</View>
						}
					/>
					<TouchableOpacity style={[styles.done, { backgroundColor: accent }]} onPress={close} activeOpacity={0.8}>
						<Text style={{ color: colors.textOnPrimary, fontWeight: FontWeight.semibold, fontSize: FontSize.md }}>
							Listo{values.length > 0 ? ` (${values.length})` : ""}
						</Text>
					</TouchableOpacity>
				</View>
			</AnimatedModal>
		</View>
	);
};

const styles = StyleSheet.create({
	container: { width: "100%" },
	button: {
		height: 48,
		borderWidth: 1,
		borderRadius: BorderRadius.sm,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		paddingLeft: Spacing.md,
		paddingRight: Spacing.sm,
	},
	selectedText: { fontSize: FontSize.md, flex: 1 },
	modalContent: { width: "100%", borderRadius: BorderRadius.md, overflow: "hidden" },
	header: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		padding: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	headerTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.semibold },
	searchWrapper: { padding: Spacing.md },
	list: { flexGrow: 0 },
	optionItem: { flexDirection: "row", alignItems: "center", gap: Spacing.sm, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md },
	optionText: { fontSize: FontSize.md, flex: 1 },
	empty: { padding: Spacing.lg, alignItems: "center" },
	done: { margin: Spacing.md, height: 48, borderRadius: BorderRadius.md, alignItems: "center", justifyContent: "center" },
});
