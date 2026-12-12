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
	/** Subsección visual: un encabezado antes de la primera opción de cada grupo (sigue siendo un solo selector). */
	group?: string;
}

interface CustomDropdownProps {
	placeholder?: string;
	options: DropdownOption[];
	value: string | null;
	onChange: (value: string | null) => void;
	colors: any;
	/** Con false no hay botón para limpiar la selección (campos obligatorios). */
	clearable?: boolean;
}

export const CustomDropdown = ({
	placeholder = "Selecciona una opción",
	options,
	value,
	onChange,
	colors,
	clearable = true,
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
		return options.filter((option) =>
			option.label.toLowerCase().includes(searchQuery.toLowerCase()),
		);
	}, [searchQuery, options]);

	return (
		<View style={styles.container}>
			{/* Botón principal */}
			<View
				style={[
					styles.dropdownButton,
					{
						backgroundColor: colors.surfaceLight,
						borderColor: colors.borderLight,
					},
				]}
			>
				<TouchableOpacity
					style={styles.dropdownButtonText}
					onPress={() => setIsOpen(true)}
					activeOpacity={0.7}
				>
					<Text
						style={[
							styles.selectedText,
							{
								color: selectedOption
									? colors.textPrimaryLight
									: colors.textSecondaryLight,
							},
						]}
						numberOfLines={1}
					>
						{selectedOption ? selectedOption.label : placeholder}
					</Text>
				</TouchableOpacity>

				{selectedOption && clearable ? (
					<TouchableOpacity
						onPress={handleClearSelection}
						style={styles.actionIcon}
					>
						<MaterialIcons
							name="close"
							size={20}
							color={colors.textSecondaryLight}
						/>
					</TouchableOpacity>
				) : (
					<TouchableOpacity
						onPress={() => setIsOpen(true)}
						style={styles.actionIcon}
					>
						<MaterialIcons
							name={isOpen ? "arrow-drop-up" : "arrow-drop-down"}
							size={24}
							color={colors.textSecondaryLight}
						/>
					</TouchableOpacity>
				)}
			</View>

			{/* Modal para mostrar las opciones */}
			<AnimatedModal
				visible={isOpen}
				onRequestClose={() => {
					setIsOpen(false);
					setSearchQuery("");
				}}
				variant="center"
				backdropOpacity={0.6}
			>
				<View
					style={[
						styles.modalContent,
						{ maxHeight: windowHeight * 0.6 },
						{ backgroundColor: colors.surfaceLight },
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
						renderItem={({ item, index }) => {
							const isSelected = item.value === value;
							const showGroup = !!item.group && item.group !== filteredOptions[index - 1]?.group;
							return (
								<>
								{showGroup && (
									<Text style={[styles.groupTitle, { color: colors.textSecondaryLight }]}>{item.group}</Text>
								)}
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
									{isSelected && (
										<MaterialIcons
											name="check"
											size={20}
											color={colors.clientBg}
										/>
									)}
								</TouchableOpacity>
								</>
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
	dropdownButton: {
		height: 48,
		borderWidth: 1,
		borderRadius: BorderRadius.sm,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
	},
	dropdownButtonText: {
		flex: 1,
		height: "100%",
		justifyContent: "center",
		paddingHorizontal: Spacing.md,
	},
	actionIcon: {
		height: "100%",
		justifyContent: "center",
		paddingHorizontal: Spacing.md,
	},
	selectedText: {
		fontSize: FontSize.md,
	},
	modalContent: {
		width: "100%",
		borderRadius: BorderRadius.md,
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
	groupTitle: {
		fontSize: FontSize.sm,
		fontWeight: "700",
		textTransform: "uppercase",
		paddingHorizontal: Spacing.md,
		paddingTop: Spacing.md,
		paddingBottom: Spacing.xs,
	},
	emptyContainer: {
		padding: Spacing.lg,
		alignItems: "center",
	},
});
