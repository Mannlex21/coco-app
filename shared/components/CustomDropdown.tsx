import { fuzzyMatches } from "@coco/shared/utils/fuzzy";
import { SelectField } from "@coco/shared/components/SelectField";
import React, { useState, useMemo } from "react";
import {
	FlatList,
	StyleSheet,
	TouchableOpacity,
	useWindowDimensions,
	View,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { MaterialIcons } from "@expo/vector-icons";
import {
	Spacing,
	FontSize,
	BorderRadius,
	Shadow,
} from "@coco/shared/config/theme";
import { SearchInput } from "@coco/shared/components/SearchInput";
import { AnimatedModal } from "@coco/shared/components/AnimatedModal";

interface DropdownOption {
	label: string;
	value: string;
	/** Texto al otro costado de la opción (p. ej. una cantidad). */
	trailing?: string;
}

interface CustomDropdownProps {
	placeholder?: string;
	options: DropdownOption[];
	value: string | null;
	onChange: (value: string | null) => void;
	colors: any;
	/** Con false no hay botón para limpiar la selección (campos obligatorios). */
	clearable?: boolean;
	/** Deshabilitado: no abre (p. ej. hasta elegir el selector del que depende). */
	disabled?: boolean;
}

export const CustomDropdown = ({
	placeholder = "Selecciona una opción",
	options,
	value,
	onChange,
	colors,
	clearable = true,
	disabled = false,
}: CustomDropdownProps) => {
	const { height: windowHeight } = useWindowDimensions();
	const [isOpen, setIsOpen] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");

	const selectedOption = options.find((opt) => opt.value === value);

	const handleSelect = (val: string) => {
		onChange(val);
		setIsOpen(false);
		setSearchQuery("");
	};

	const handleClearSelection = () => {
		onChange(null);
	};

	// Filtro en tiempo real por el label
	const filteredOptions = useMemo(() => {
		if (!searchQuery.trim()) return options;
		return options.filter((option) => fuzzyMatches(searchQuery, option.label));
	}, [searchQuery, options]);

	return (
		<View style={styles.container}>
			{/* Botón principal */}
			<SelectField
				value={selectedOption?.label}
				placeholder={placeholder}
				disabled={disabled}
				onPress={() => setIsOpen(true)}
				right={
					selectedOption && clearable ? (
						<TouchableOpacity onPress={handleClearSelection} style={styles.actionIcon} accessibilityLabel="Quitar selección">
							<MaterialIcons name="close" size={20} color={colors.textSecondaryLight} />
						</TouchableOpacity>
					) : undefined
				}
			/>

			{/* Modal para mostrar las opciones */}
			<AnimatedModal
				visible={isOpen}
				onRequestClose={() => {
					setIsOpen(false);
					setSearchQuery("");
				}}
				variant="center"
			>
				<View
					style={[
						styles.modalContent,
						{ maxHeight: windowHeight * 0.6 },
						{ backgroundColor: colors.surfaceLight, borderColor: colors.borderStrong },
						Shadow.md,
					]}
				>
					<View
						style={[
							styles.header,
							{ borderBottomColor: colors.borderLight },
						]}
					>
						<Text
							style={[
								styles.headerTitle,
								{ color: colors.textPrimaryLight },
							]}
						>
							{placeholder}
						</Text>
						<TouchableOpacity
							onPress={() => {
								setIsOpen(false);
								setSearchQuery("");
							}}
						>
							<MaterialIcons
								name="close"
								size={22}
								color={colors.textSecondaryLight}
							/>
						</TouchableOpacity>
					</View>

					{/* 🔍 AQUÍ ESTÁ TU COMPONENTE SEARCHINPUT */}
					<View style={styles.searchWrapper}>
						<SearchInput
							placeholder="Buscar..."
							value={searchQuery}
							onChangeText={setSearchQuery}
							colors={colors}
						/>
					</View>

					<FlatList
						data={filteredOptions}
						keyExtractor={(item) => item.value}
						contentContainerStyle={styles.listContent}
						keyboardShouldPersistTaps="handled"
						renderItem={({ item }) => {
							const isSelected = item.value === value;
							return (
								<TouchableOpacity
									style={[
										styles.optionItem,
										isSelected && {
											backgroundColor: colors.inputBg,
										},
									]}
									onPress={() => handleSelect(item.value)}
								>
									<Text
										style={[
											styles.optionText,
											{
												color: isSelected
													? colors.clientBg
													: colors.textPrimaryLight,
												fontWeight: isSelected
													? "600"
													: "400",
											},
										]}
									>
										{item.label}
									</Text>
									{item.trailing !== undefined && (
										<Text style={[styles.optionTrailing, { color: colors.textSecondaryLight }]}>{item.trailing}</Text>
									)}
									{isSelected && (
										<MaterialIcons
											name="check"
											size={20}
											color={colors.clientBg}
										/>
									)}
								</TouchableOpacity>
							);
						}}
						ListEmptyComponent={
							<View style={styles.emptyContainer}>
								<Text
									style={{
										color: colors.textSecondaryLight,
										fontSize: FontSize.md,
									}}
								>
									No se encontraron resultados
								</Text>
							</View>
						}
					/>
				</View>
			</AnimatedModal>
		</View>
	);
};

const styles = StyleSheet.create({
	container: {
		width: "100%",
	},
	actionIcon: { alignSelf: "stretch", justifyContent: "center", paddingHorizontal: Spacing.md },
	modalContent: {
		width: "100%",
		borderRadius: BorderRadius.md,
		borderWidth: 1,
		overflow: "hidden",
	},
	header: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		padding: Spacing.md,
		borderBottomWidth: StyleSheet.hairlineWidth,
	},
	headerTitle: {
		fontSize: FontSize.lg,
		fontWeight: "600",
	},
	searchWrapper: {
		padding: Spacing.md, // Le damos aire al rededor de tu componente
	},
	listContent: {
		paddingVertical: Spacing.xs,
	},
	optionItem: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: Spacing.md,
		paddingHorizontal: Spacing.md,
	},
	optionText: {
		fontSize: FontSize.md,
		flex: 1,
	},
	optionTrailing: {
		fontSize: FontSize.sm,
		marginLeft: Spacing.sm,
	},
	emptyContainer: {
		padding: Spacing.lg,
		alignItems: "center",
	},
});
