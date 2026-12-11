import React, { useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Text } from "@coco/shared/components/Typography";
import { FontSize } from "@coco/shared/config/theme";
import { useTheme } from "@coco/shared/hooks/useTheme";
import { listBusinesses, type BusinessSort, type BusinessStatus } from "@/api/admin";
import { useDebounced, usePagedList } from "@/hooks/useAdminData";
import { SearchList } from "@/components/SearchList";
import { SortMenu } from "@/components/SortMenu";
import { Avatar, Badge, FilterTabs, Row, TabScreen } from "@/components/ui";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { BUSINESS_STATUS } from "@/utils/labels";
import { money } from "@/utils/format";

const STATUS_FILTERS: { value: BusinessStatus | null; label: string }[] = [
	{ value: null, label: "Todos" },
	{ value: "active", label: "Activos" },
	{ value: "pending_approval", label: "Por aprobar" },
	{ value: "suspended", label: "Suspendidos" },
	{ value: "inactive", label: "Inactivos" },
];

const SORTS: { value: BusinessSort; label: string }[] = [
	{ value: "recent", label: "Recientes" },
	{ value: "debt", label: "Mayor adeudo" },
	{ value: "orders", label: "Más pedidos" },
	{ value: "name", label: "Nombre" },
];

export const BusinessesScreen = () => {
	const tabBarSpace = useTabBarClearance();
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const { colors } = useTheme();
	const [search, setSearch] = useState("");
	const [status, setStatus] = useState<BusinessStatus | null>(null);
	const [sort, setSort] = useState<BusinessSort>("recent");
	// Los accesos del Resumen abren la lista ya filtrada u ordenada.
	useEffect(() => {
		if (!route.params) return;
		if ("status" in route.params) setStatus(route.params.status ?? null);
		if (route.params.sort) setSort(route.params.sort);
	}, [route.params?.status, route.params?.sort, route.params?.nonce]);
	const q = useDebounced(search);
	const list = usePagedList((offset) => listBusinesses({ search: q, status, sort, offset }), [q, status, sort]);

	return (
		<TabScreen title="Negocios">
			<SearchList
				list={list}
				search={search}
				onSearch={setSearch}
				placeholder="Buscar por negocio, dueño, correo o teléfono"
				keyOf={(b) => b.id}
				emptyTitle="Sin resultados"
				emptyText="Prueba con otro filtro o búsqueda."
				bottomSpace={tabBarSpace}
				header={
					<FilterTabs
						value={status}
						onChange={setStatus}
						options={STATUS_FILTERS}
						leading={<SortMenu value={sort} onChange={setSort} options={SORTS} />}
					/>
				}
				renderRow={(b, last) => (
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
		</TabScreen>
	);
};
