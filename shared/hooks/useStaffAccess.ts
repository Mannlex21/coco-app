import { create } from "zustand";
import type { MyStaffMembership, StaffPermission } from "@coco/shared/core/entities";
import { useAppStore } from "@coco/shared/hooks/useAppStore";

interface StaffAccessState {
	memberships: MyStaffMembership[];
	setMemberships: (memberships: MyStaffMembership[]) => void;
}

/** Vínculos de la cuenta como trabajador (los carga useMyStaffMemberships; se limpia al salir). */
export const useStaffAccessStore = create<StaffAccessState>((set) => ({
	memberships: [],
	setMemberships: (memberships) => set({ memberships }),
}));

/** true si la cuenta es el dueño del negocio activo (no un trabajador). */
export const useIsOwner = (): boolean =>
	useAppStore((s) => !!s.user && !!s.activeBusiness && s.activeBusiness.ownerId === s.user.id);

/**
 * ¿Puede la cuenta hacer `permission` en el negocio activo? El dueño siempre; un trabajador solo si su
 * vínculo está activo y la casilla marcada. La base lo vuelve a validar: esto solo oculta lo que no se puede.
 */
export const usePermission = (permission: StaffPermission): boolean => {
	const isOwner = useIsOwner();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const granted = useStaffAccessStore((s) =>
		s.memberships.some((m) => m.businessId === businessId && m.status === "active" && m.permissions[permission] === true),
	);
	return isOwner || granted;
};

/** Como usePermission pero para cualquier negocio de la lista (p. ej. el menú de "Tus negocios"). */
export const usePermissionIn = () => {
	const userId = useAppStore((s) => s.user?.id);
	const memberships = useStaffAccessStore((s) => s.memberships);
	return (business: { id: string; ownerId: string }, permission: StaffPermission): boolean =>
		business.ownerId === userId ||
		memberships.some((m) => m.businessId === business.id && m.status === "active" && m.permissions[permission] === true);
};
