import { BusinessImage } from "@coco/shared/components/BusinessImage";
import { canOpenBusiness } from "@/utils/businessStatus";
import {
	View,
	StyleSheet,
	TouchableOpacity,
	ActivityIndicator,
} from "react-native";
import { Text } from "@coco/shared/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { useAppStore } from "@coco/shared/hooks";
import { useDialog, useContextMenu } from "@coco/shared/providers";
import { useNavigation } from "@react-navigation/native";
import { FontSize, FontWeight, Spacing } from "@coco/shared/config/theme";
import { useBusiness, useUser } from "@coco/shared/hooks/supabase";
import { Business } from "@coco/shared/core/entities";
import { ContextMenuItem } from "@coco/shared/components";
import { MenuCard, MenuRow, MenuSectionTitle } from "@coco/shared/components/MenuKit";
import { useConfirmClose } from "@/hooks/useConfirmClose";
import { usePermissionIn } from "@coco/shared/hooks/useStaffAccess";
import { useIsTablet } from "@coco/shared/hooks/useIsTablet";
import { businessSections } from "@/screens/Profile/BusinessSections";
import { useBusinessLimit } from "@/hooks/useBusinessLimit";
import { businessList, PROFILE_BUSINESSES } from "@coco/shared/utils/businessLimit";
import { plain } from "@coco/shared/utils/text";

/** `all`: la lista completa (pantalla «Tus negocios»); sin él, la corta de Perfil. */
export const BusinessSelectorCard = ({ all, search = "" }: { all?: boolean; search?: string }) => {
	const { colors } = useTheme();
	const { showDialog } = useDialog();
	const { showContextMenu } = useContextMenu();
	const navigation = useNavigation<any>();

	const { activeBusiness, setActiveBusiness, user } = useAppStore();
	const isStaffMode = useAppStore((s) => s.accessMode === "staff");
	const userId = user?.id;
	const { updateLastActiveBusiness } = useUser();
	const { businesses, loadings, toggleBusinessStatus } = useBusiness();
	const confirmClose = useConfirmClose();
	const can = usePermissionIn();
	const tablet = useIsTablet();
	const limit = useBusinessLimit();

	const separatorColor = colors.borderLight;
	const textColor = colors.textPrimaryLight;
	const subTextColor = colors.textSecondaryLight;
	const iconColor = colors.textSecondaryLight;

	const handleSelectBusiness = async (business: Business) => {
		setActiveBusiness(business);
		await updateLastActiveBusiness(business);
		showDialog({
			title: "Negocio Seleccionado",
			message: `Ahora estás gestionando "${business.name}".`,
			intent: "success",
		});
	};

	const handleRegisterBusiness = () => {
		navigation.navigate("BusinessSetup", { title: "Registrar Negocio" });
	};

	const getMenuOptions = (business: Business): ContextMenuItem[] => {
		if (!business || !colors) return [];

		const isSelected = business.id === activeBusiness?.id;
		const options: ContextMenuItem[] = [];

		if (!isSelected) {
			options.push({
				label: "Gestionar Negocio",
				icon: (
					<Ionicons
						name="arrow-forward-circle"
						size={20}
						color={colors.businessBg}
					/>
				),
				onPress: () => handleSelectBusiness(business),
			});
		}

		const canOpen = canOpenBusiness(business.status);
		const openOption: ContextMenuItem[] = canOpen && can(business, "business_toggle")
			? [
					{
						label: business.isOpen
							? "Cerrar Negocio"
							: "Abrir Negocio",
						textColor: business.isOpen
							? colors.error
							: colors.businessBg,
						iconBg: business.isOpen
							? colors.errorLight
							: colors.successLight,
						icon: (
							<Ionicons
								name={
									business.isOpen
										? "close-circle"
										: "checkmark-circle"
								}
								size={20}
								color={
									business.isOpen
										? colors.error
										: colors.businessBg
								}
							/>
						),
						onPress: () => {
							confirmClose(business, async () => {
								await toggleBusinessStatus(
									business.id,
									business.isOpen,
								);
							});
						},
					},
				]
			: [];

		const infoOption: ContextMenuItem[] = business.ownerId === userId
			? [
					{
						label: "Información del negocio",
						icon: <Ionicons name="pencil" size={20} color={colors.textPrimaryLight} />,
						onPress: () => navigation.navigate("BusinessSetup", { business }),
					},
					{
						label: "Zonas que atiendes",
						icon: <Ionicons name="map-outline" size={20} color={colors.textPrimaryLight} />,
						onPress: () => navigation.navigate("BusinessCoverage", { business }),
					},
				]
			: [];
		const hoursOption: ContextMenuItem[] = can(business, "hours_edit")
			? [
					{
						label: "Horarios",
						icon: <Ionicons name="hourglass-outline" size={20} color={colors.textPrimaryLight} />,
						onPress: () => navigation.navigate("BusinessSchedule", { business }),
					},
				]
			: [];

		return [...options, ...infoOption, ...hoursOption, ...openOption];
	};
	const handleOpenMenu = (business: Business) => {
		// En tablet y web el negocio activo abre sus pestañas; abrirlo o cerrarlo está en Inicio.
		if (tablet && business.id === activeBusiness?.id) {
			const sections = businessSections(business, userId, can);
			if (sections.length > 1) return navigation.navigate(sections[0].route, { business });
		}
		showContextMenu(business.name, getMenuOptions(business));
	};

	const visible = businessList(businesses as Business[], activeBusiness?.id, !all).filter((b) => plain(b.name).includes(plain(search)));
	const more = !all && businesses.length > PROFILE_BUSINESSES;
	// Debajo de los negocios, en Perfil: «Ver más», registrar otro o el aviso del tope.
	const footer = more || (!all && !isStaffMode);

	return (
		<View style={styles.wrap}>
			{!all && <MenuSectionTitle>{isStaffMode ? "Donde trabajo" : "Tus negocios"}</MenuSectionTitle>}
			<MenuCard>
				{loadings.fetch ? (
					<View style={styles.loadingContainer}>
						<ActivityIndicator size="small" color={colors.businessBg} />
						<Text style={[styles.loadingText, { color: subTextColor }]}>Cargando sucursales...</Text>
					</View>
				) : (
					<>
						{visible.map((business: Business, index: number) => {
							const isSelected = business.id === activeBusiness?.id;
							const isLast = index === visible.length - 1 && !footer;
							return (
								<MenuRow
									key={business.id}
									title={business.name}
									titleColor={isSelected ? colors.businessBg : undefined}
									leading={
										<BusinessImage
											kind="logo"
											uri={business.logoUrl}
											style={[styles.logo, isSelected && { borderColor: colors.businessBg }]}
										/>
									}
									right={
										isSelected ? (
											<Ionicons name="checkmark-circle" size={20} color={colors.businessBg} />
										) : (
											<Ionicons name="ellipsis-horizontal" size={18} color={subTextColor} />
										)
									}
									onPress={() => handleOpenMenu(business)}
									last={isLast}
								/>
							);
						})}
						{visible.length === 0 && (
							<Text style={[styles.emptyText, { color: subTextColor }]}>
								{search ? "Ningún negocio con ese nombre." : isStaffMode ? "Aún no trabajas en ningún negocio." : "Aún no tienes negocios registrados."}
							</Text>
						)}
						{more ? (
							<MenuRow
								title={`Ver más (${businesses.length})`}
								leading={<Ionicons name="list" size={22} color={iconColor} />}
								onPress={() => navigation.navigate("MyBusinesses")}
								last
							/>
						) : all || isStaffMode ? null : businesses.length < limit ? (
							<MenuRow
								title="Registrar otro negocio"
								leading={<Ionicons name="add-circle" size={22} color={iconColor} />}
								onPress={handleRegisterBusiness}
								last
							/>
						) : (
							<Text style={[styles.emptyText, { color: subTextColor }]}>Tu cuenta admite hasta {limit} negocios.</Text>
						)}
					</>
				)}
			</MenuCard>
		</View>
	);
};

const styles = StyleSheet.create({
	wrap: { gap: Spacing.sm },
	logo: { width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: "transparent" },
	loadingContainer: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: Spacing.lg },
	loadingText: { marginLeft: Spacing.sm, fontSize: FontSize.sm },
	emptyText: { textAlign: "center", fontSize: FontSize.sm, paddingVertical: Spacing.md },
});
