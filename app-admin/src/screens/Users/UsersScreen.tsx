import React, { useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { listUsers, type UserRole, type UserStatus } from "@/api/admin";
import { useDebounced, usePagedList } from "@/hooks/useAdminData";
import { SearchList } from "@/components/SearchList";
import { Avatar, Badge, FilterTabs, Row, TabScreen } from "@/components/ui";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { USER_ROLE, USER_STATUS } from "@/utils/labels";

type Filter = UserRole | "suspended" | null;

const FILTERS: { value: Filter; label: string }[] = [
	{ value: null, label: "Todos" },
	{ value: "client", label: "Clientes" },
	{ value: "business", label: "Dueños" },
	{ value: "driver", label: "Repartidores" },
	{ value: "admin", label: "Admins" },
	{ value: "suspended", label: "Suspendidos" },
];

export const UsersScreen = () => {
	const tabBarSpace = useTabBarClearance();
	const navigation = useNavigation<any>();
	const route = useRoute<any>();
	const [search, setSearch] = useState("");
	const [filter, setFilter] = useState<Filter>(null);
	// Los accesos del Resumen abren la lista ya filtrada.
	useEffect(() => {
		if (route.params && "filter" in route.params) setFilter(route.params.filter ?? null);
	}, [route.params?.filter, route.params?.nonce]);
	const q = useDebounced(search);
	const list = usePagedList(
		(offset) =>
			listUsers({
				search: q,
				role: filter && filter !== "suspended" ? filter : null,
				status: filter === "suspended" ? ("suspended" as UserStatus) : null,
				offset,
			}),
		[q, filter],
	);

	return (
		<TabScreen title="Usuarios">
			<SearchList
				list={list}
				search={search}
				onSearch={setSearch}
				placeholder="Buscar por nombre, correo o teléfono"
				keyOf={(u) => u.id}
				emptyTitle="Sin resultados"
				emptyText="Prueba con otro filtro o búsqueda."
				bottomSpace={tabBarSpace}
				header={<FilterTabs value={filter} onChange={setFilter} options={FILTERS} />}
				renderRow={(u) => (
					<Row
						title={u.name || u.email || "Sin nombre"}
						subtitle={`${(u.roles?.length ? u.roles : [u.role]).map((r) => USER_ROLE[r] ?? r).join(" · ")}${u.email ? ` · ${u.email}` : ""}`}
						leading={<Avatar name={u.name ?? u.email} uri={u.avatar_url} />}
						onPress={() => navigation.navigate("UserDetail", { id: u.id })}
						meta={
							u.status === "suspended" ? (
								<Badge label={USER_STATUS.suspended.label} tone="error" />
							) : u.status === "partial" ? (
								<Badge label={USER_STATUS.partial.label} tone="warning" />
							) : u.driver_approval === "pending" ? (
								<Badge label="Repartidor por revisar" tone="warning" />
							) : u.driver_approval === "rejected" ? (
								<Badge label="Repartidor rechazado" tone="error" />
							) : u.is_online ? (
								<Badge label="En línea" tone="success" />
							) : undefined
						}
					/>
				)}
			/>
		</TabScreen>
	);
};
