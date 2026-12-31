/** Tope normal mientras llega el de la cuenta (`public.max_businesses()`, que es quien lo hace cumplir). */
export const MAX_BUSINESSES = 2;

/** En Perfil caben tres negocios; con más, la lista completa va en «Tus negocios». */
export const PROFILE_BUSINESSES = 3;

/** Los negocios por nombre; en Perfil (`short`) solo tres, con el activo primero para que no se pierda. */
export const businessList = <T extends { id: string; name: string }>(list: T[], activeId?: string, short = false): T[] => {
	const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name, "es"));
	if (!short || sorted.length <= PROFILE_BUSINESSES) return sorted;
	return sorted.sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId)).slice(0, PROFILE_BUSINESSES);
};
