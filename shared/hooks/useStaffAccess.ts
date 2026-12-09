import { useEffect } from "react";
import { create } from "zustand";
import type { MyStaffMembership, StaffPermission } from "@coco/shared/core/entities";
import { useAppStore } from "@coco/shared/hooks/useAppStore";
import { isOnShift } from "@coco/shared/utils/weeklySchedule";

interface StaffAccessState {
	memberships: MyStaffMembership[];
	/** Los vínculos ya se cargaron al menos una vez en esta sesión. */
	loaded: boolean;
	/** Reloj del turno (ms): cambia cada medio minuto para que los permisos reaccionen al horario. */
	now: number;
	setMemberships: (memberships: MyStaffMembership[]) => void;
	reset: () => void;
	tick: () => void;
}

/** Vínculos de la cuenta como trabajador (los carga useMyStaffMemberships; se limpia al salir). */
export const useStaffAccessStore = create<StaffAccessState>((set) => ({
	memberships: [],
	loaded: false,
	now: Date.now(),
	setMemberships: (memberships) => set({ memberships, loaded: true }),
	reset: () => set({ memberships: [], loaded: false }),
	tick: () => set({ now: Date.now() }),
}));

/** Vínculo activo y dentro de su horario laboral (sin horario = siempre). */
export const isMembershipOnShift = (m: MyStaffMembership, now: number) =>
	m.status === "active" && isOnShift(m.schedule, m.timezone, new Date(now));

/** Monta el reloj de turnos una vez (navegador principal). */
export const useShiftClock = () => {
	const tick = useStaffAccessStore((s) => s.tick);
	useEffect(() => {
		const id = setInterval(tick, 30_000);
		return () => clearInterval(id);
	}, [tick]);
};

/** true si la cuenta es el dueño del negocio activo (no un trabajador). */
export const useIsOwner = (): boolean =>
	useAppStore((s) => !!s.user && !!s.activeBusiness && s.activeBusiness.ownerId === s.user.id);

/**
 * ¿Puede la cuenta hacer `permission` en el negocio activo? El dueño siempre; un trabajador solo con su vínculo
 * activo, dentro de su horario y con la casilla marcada. La base lo vuelve a validar: esto solo oculta lo que no se puede.
 */
export const usePermission = (permission: StaffPermission): boolean => {
	const isOwner = useIsOwner();
	const businessId = useAppStore((s) => s.activeBusiness?.id);
	const granted = useStaffAccessStore((s) =>
		s.memberships.some(
			(m) => m.businessId === businessId && m.permissions[permission] === true && isMembershipOnShift(m, s.now),
		),
	);
	return isOwner || granted;
};

/** Como usePermission pero para cualquier negocio de la lista (p. ej. el menú de "Tus negocios"). */
export const usePermissionIn = () => {
	const userId = useAppStore((s) => s.user?.id);
	const memberships = useStaffAccessStore((s) => s.memberships);
	const now = useStaffAccessStore((s) => s.now);
	return (business: { id: string; ownerId: string }, permission: StaffPermission): boolean =>
		business.ownerId === userId ||
		memberships.some(
			(m) => m.businessId === business.id && m.permissions[permission] === true && isMembershipOnShift(m, now),
		);
};

/**
 * Entrada como empleado: con vínculos activos pero ninguno en horario no se puede trabajar (`blocked`).
 * Sin vínculos activos sí se entra: así el empleado nuevo genera su código y acepta invitaciones.
 */
export const useStaffGate = () => {
	const mode = useAppStore((s) => s.accessMode);
	const loaded = useStaffAccessStore((s) => s.loaded);
	const memberships = useStaffAccessStore((s) => s.memberships);
	const now = useStaffAccessStore((s) => s.now);
	const active = memberships.filter((m) => m.status === "active");
	const onShift = active.filter((m) => isMembershipOnShift(m, now));
	return {
		isStaffMode: mode === "staff",
		loaded,
		activeLinks: active,
		onShiftLinks: onShift,
		blocked: mode === "staff" && loaded && active.length > 0 && onShift.length === 0,
	};
};
