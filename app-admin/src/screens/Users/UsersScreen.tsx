import React, { useCallback, useEffect, useState } from "react";
import { useNavigation, useRoute } from "@react-navigation/native";
import { listUsers, type UserRole, type UserStatus } from "@/api/admin";
import { useDebounced, usePagedList } from "@/hooks/useAdminData";
import { SearchList } from "@/components/SearchList";
import { Avatar, Badge, Row, TabScreen } from "@/components/ui";
import { AccessGrid, useBackToGrid, type Access } from "@/components/AccessGrid";
import { FilterButton, type FilterGroup, type FilterValues } from "@coco/shared/components/FilterButton";
import { useTabBarClearance } from "@coco/shared/hooks/useTabBarClearance";
import { USER_ROLE, USER_STATUS } from "@/utils/labels";

type Role = "all" | UserRole;

const TYPES: Access<Role>[] = [
	{ value: "all", label: "Todos", icon: "people-outline" },
	{ value: "client", label: "Clientes", icon: "person-outline" },
	{ value: "business", label: "Dueños", icon: "storefront-outline" },
	{ value: "driver", label: "Repartidores", icon: "bicycle-outline" },
	{ value: "admin", label: "Admins", icon: "shield-checkmark-outline" },
];

const FILTERS: FilterGroup[] = [
	{ key: "status", title: "Estado", options: [{ value: "active", label: "Activos" }, { value: "suspended", label: "Suspendidos" }] },
];

export const UsersScreen = () => {
	const route = useRoute<any>();
	// null = la cuadrícula de tipos de cuenta.
	const [role, setRole] = useState<Role | null>(null);
	const [filters, setFilters] = useState<FilterValues>({});
	// Los accesos del Resumen abren la lista ya filtrada.
	useEffect(() => {
		const filter = route.params?.filter;
		if (!filter) return;
		setRole(filter === "suspended" ? "all" : filter);
		setFilters(filter === "suspended" ? { status: "suspended" } : {});
	}, [route.params?.filter, route.params?.nonce]);
	const close = useCallback(() => {
		setRole(null);
		setFilters({});
	}, []);
	useBackToGrid(role !== null, close);
	const current = TYPES.find((t) => t.value === role);

	return (
		<TabScreen title={current?.label ?? "Usuarios"} onBack={current && close}>
			{current ? (
				<UserList key={current.value} role={current.value} filters={filters} onFilters={setFilters} />
			) : (
				<AccessGrid accesses={TYPES} onPick={setRole} />
			)}
		</TabScreen>
	);
};

const UserList = ({ role, filters, onFilters }: { role: Role; filters: FilterValues; onFilters: (values: FilterValues) => void }) => {
	const tabBarSpace = useTabBarClearance();
	const navigation = useNavigation<any>();
	const [search, setSearch] = useState("");
	const q = useDebounced(search);
	const status = (filters.status || null) as UserStatus | null;
	const list = usePagedList((offset) => listUsers({ search: q, role: role === "all" ? null : role, status, offset }), [q, role, status]);

	return (
		<SearchList
			list={list}
			search={search}
			onSearch={setSearch}
			placeholder="Buscar por nombre, correo o teléfono"
			keyOf={(u) => u.id}
			emptyTitle="Sin resultados"
			emptyText="Prueba con otro filtro o búsqueda."
			bottomSpace={tabBarSpace}
			filter={<FilterButton groups={FILTERS} values={filters} onChange={onFilters} />}
			renderRow={(u) => (
				<Row
					last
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
	);
};
