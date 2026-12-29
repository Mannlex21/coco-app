import React, { useCallback, useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listBusinesses, type BusinessSort, type BusinessStatus } from "@/api/admin";
import { useDebounced, usePagedList } from "@/hooks/useAdminData";
import { SearchList } from "@/components/SearchList";
import { Avatar, Badge, Row, TabScreen } from "@/components/ui";
import { AccessGrid, useBackToGrid, type Access } from "@/components/AccessGrid";
import { FilterButton, type FilterGroup, type FilterValues } from "@coco/shared/components/FilterButton";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { BUSINESS_STATUS } from "@/utils/labels";
import { money } from "@/utils/format";

type Section = "all" | BusinessStatus;

const SECTIONS: Access<Section>[] = [
	{ value: "all", label: "Todos", icon: "storefront-outline" },
	{ value: "active", label: "Activos", icon: "checkmark-circle-outline" },
	{ value: "pending_approval", label: "Por aprobar", icon: "time-outline" },
	{ value: "suspended", label: "Suspendidos", icon: "ban-outline" },
	{ value: "inactive", label: "Inactivos", icon: "pause-circle-outline" },
];

const FILTERS: FilterGroup[] = [
	{
		key: "sort",
		title: "Ordenar por",
		defaultValue: "recent",
		options: [
			{ value: "recent", label: "Recientes" },
			{ value: "debt", label: "Mayor adeudo" },
			{ value: "orders", label: "Más pedidos" },
			{ value: "name", label: "Nombre" },
		],
	},
];

export const BusinessesScreen = () => {
	const route = useRoute<any>();
	// null = la cuadrícula de estados.
	const [section, setSection] = useState<Section | null>(null);
	const [filters, setFilters] = useState<FilterValues>({});
	// Los accesos del Resumen abren la lista ya filtrada u ordenada.
	useEffect(() => {
		if (!route.params || !("status" in route.params)) return;
		setSection(route.params.status ?? "all");
		setFilters(route.params.sort ? { sort: route.params.sort } : {});
	}, [route.params?.status, route.params?.sort, route.params?.nonce]);
	const close = useCallback(() => {
		setSection(null);
		setFilters({});
	}, []);
	useBackToGrid(section !== null, close);
	const current = SECTIONS.find((x) => x.value === section);

	return (
		<TabScreen title={current?.label ?? "Negocios"} onBack={current && close}>
			{current ? (
				<BusinessList key={current.value} section={current.value} filters={filters} onFilters={setFilters} />
			) : (
				<AccessGrid accesses={SECTIONS} onPick={setSection} />
			)}
		</TabScreen>
	);
};

const BusinessList = ({ section, filters, onFilters }: { section: Section; filters: FilterValues; onFilters: (values: FilterValues) => void }) => {
	const tabBarSpace = useTabBarClearance();
	const navigation = useNavigation<any>();
	const { colors } = useTheme();
	const [search, setSearch] = useState("");
	const q = useDebounced(search);
	const status = section === "all" ? null : section;
	const sort = (filters.sort || "recent") as BusinessSort;
	const list = usePagedList((offset) => listBusinesses({ search: q, status, sort, offset }), [q, status, sort]);

	return (
		<SearchList
			list={list}
			search={search}
			onSearch={setSearch}
			placeholder="Buscar por negocio, dueño, correo o teléfono"
			keyOf={(b) => b.id}
			emptyTitle="Sin resultados"
			emptyText="Prueba con otro filtro o búsqueda."
			bottomSpace={tabBarSpace}
			filter={<FilterButton groups={FILTERS} values={filters} onChange={onFilters} />}
			renderRow={(b) => (
				<Row
					last
					title={b.name}
					subtitle={b.owner_name ?? b.phone}
					leading={<Avatar business name={b.name} uri={b.logo_url} />}
					onPress={() => navigation.navigate("BusinessDetail", { id: b.id })}
					meta={<Badge label={BUSINESS_STATUS[b.status]?.label ?? b.status} tone={BUSINESS_STATUS[b.status]?.tone} />}
					right={
						b.weekly_debt > 0 ? (
							<Text style={{ color: colors.warning, fontSize: FontSize.md, fontWeight: "700" }}>{money(b.weekly_debt)}</Text>
						) : undefined
					}
				/>
			)}
		/>
	);
};
