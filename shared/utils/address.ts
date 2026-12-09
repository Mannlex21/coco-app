import { MX_STATES } from "@coco/shared/data/mexicoGeo";

/** Dirección desglosada. Se guarda en la columna `address_parts` (jsonb) de user_addresses y businesses. */
export type AddressParts = {
	country: string;
	state: string;
	municipality: string;
	/** Colonia, barrio o localidad (texto libre: el catálogo oficial es demasiado grande y cambia). */
	locality: string;
	street: string;
	extNumber: string;
	intNumber: string;
	postalCode: string;
	/** Referencias para llegar ("portón azul", "frente a la tienda"). */
	notes: string;
};

export const COUNTRY = "México";

export const emptyAddress = (): AddressParts => ({
	country: COUNTRY,
	state: "",
	municipality: "",
	locality: "",
	street: "",
	extNumber: "",
	intNumber: "",
	postalCode: "",
	notes: "",
});

/** Lee lo guardado en la base (jsonb) sin fiarse de su forma: cualquier campo ausente queda vacío. */
export const parseAddressParts = (raw: unknown): AddressParts => {
	const base = emptyAddress();
	if (!raw || typeof raw !== "object") return base;
	const r = raw as Record<string, unknown>;
	for (const k of Object.keys(base) as (keyof AddressParts)[]) {
		if (typeof r[k] === "string") base[k] = r[k] as string;
	}
	return base;
};

export const STATE_NAMES = MX_STATES.map(([name]) => name);

export const municipalitiesOf = (state: string): readonly string[] =>
	MX_STATES.find(([name]) => name === state)?.[1] ?? [];

/** Texto de una sola línea que ven pedidos, repartidores y negocios (columna `address`). */
export const formatAddress = (p: AddressParts): string => {
	const street = [p.street.trim(), p.extNumber.trim() && `#${p.extNumber.trim()}`, p.intNumber.trim() && `Int. ${p.intNumber.trim()}`]
		.filter(Boolean)
		.join(" ");
	const parts = [
		street,
		p.locality.trim(),
		p.postalCode.trim() && `CP ${p.postalCode.trim()}`,
		p.municipality,
		p.state,
	].filter(Boolean);
	const text = parts.join(", ");
	return p.notes.trim() ? `${text}. Ref: ${p.notes.trim()}` : text;
};

/** Primer problema de la dirección, o null si está completa. */
export type AddressField = "postalCode" | "state" | "municipality" | "locality" | "street" | "extNumber";

/** Problemas de la dirección por campo, para mostrarlos bajo cada uno. Vacío = dirección válida. */
export const validateAddressFields = (p: AddressParts): Partial<Record<AddressField, string>> => {
	const errors: Partial<Record<AddressField, string>> = {};
	if (!/^\d{5}$/.test(p.postalCode.trim())) errors.postalCode = "El código postal debe tener 5 dígitos.";
	if (!p.state) errors.state = "Elige el estado.";
	if (!municipalitiesOf(p.state).includes(p.municipality)) errors.municipality = "Elige el municipio.";
	if (p.locality.trim().length < 2) errors.locality = "Escribe la colonia o localidad.";
	if (p.street.trim().length < 3) errors.street = "Escribe la calle.";
	if (!p.extNumber.trim()) errors.extNumber = 'Escribe el número exterior (o "S/N").';
	return errors;
};

/** Primer problema de la dirección (para quien solo necesita un mensaje), o null si es válida. */
export const validateAddress = (p: AddressParts): string | null =>
	Object.values(validateAddressFields(p))[0] ?? null;

export interface PostalCodeInfo {
	state: string;
	municipality: string;
	/** Colonias y asentamientos de ese código postal. */
	localities: string[];
}

type PostalTable = Record<string, [stateIndex: number, municipalityIndex: number, localities: string]>;
let postalTable: PostalTable | undefined;

/**
 * Estado, municipio y colonias de un código postal (catálogo SEPOMEX guardado en la app), o null si no existe.
 * La tabla pesa unos 3 MB: se carga la primera vez que se consulta y no al abrir la app.
 */
export const lookupPostalCode = (postalCode: string): PostalCodeInfo | null => {
	if (!/^\d{5}$/.test(postalCode)) return null;
	postalTable ??= require("../data/mexicoPostalCodes.json") as PostalTable;
	const row = postalTable[postalCode];
	if (!row) return null;
	const [name, municipalities] = MX_STATES[row[0]];
	return { state: name, municipality: municipalities[row[1]], localities: row[2].split("|") };
};
