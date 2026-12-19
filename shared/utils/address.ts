import { MX_STATES } from "@coco/shared/data/mexicoGeo";

/** Dirección desglosada. Se guarda en la columna `address_parts` (jsonb) de user_addresses y businesses. */
export type AddressParts = {
	country: string;
	state: string;
	municipality: string;
	/** Colonia, barrio o localidad (texto libre: el catálogo oficial es demasiado grande y cambia). */
	locality: string;
	/**
	 * Zona de reparto foránea del municipio (localidad del INEGI lejos de la cabecera, ej. "Coamiles" en Tuxpan) o ""
	 * si la dirección está en la zona base (la cabecera con sus colonias). Se calcula sola; ver `matchZone`.
	 */
	zone: string;
	street: string;
	extNumber: string;
	intNumber: string;
	postalCode: string;
	/** Referencias para llegar ("portón azul", "frente a la tienda"). */
	notes: string;
	/** Tipo de lugar (house, apartment, office, other) o "" en direcciones sin elegirlo. */
	placeType: string;
};

export const COUNTRY = "México";

export const emptyAddress = (): AddressParts => ({
	country: COUNTRY,
	state: "",
	municipality: "",
	locality: "",
	zone: "",
	street: "",
	extNumber: "",
	intNumber: "",
	postalCode: "",
	notes: "",
	placeType: "",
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

// ---------- Zonas de reparto ----------
// La unidad del alcance y las tarifas es la zona: la zona base de un municipio (su cabecera con todas sus colonias,
// clave "Estado|Municipio") o una zona foránea (localidad del INEGI lejos de la cabecera, clave
// "Estado|Municipio|Localidad"). Catálogo en shared/data/mexicoZones.json (scripts/generate-inegi-localities.mjs).

type ZoneTable = Record<string, string[]>;
let zoneTable: ZoneTable | undefined;

/** Zonas foráneas de un municipio (nombres de localidad), vacío si no tiene. Se carga la primera vez que se pide. */
export const zonesOf = (state: string, municipality: string): readonly string[] => {
	zoneTable ??= require("../data/mexicoZones.json") as ZoneTable;
	return zoneTable[`${state}|${municipality}`] ?? [];
};

const plain = (s: string) =>
	s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Zona foránea cuyo nombre es el de la colonia o localidad escrita (sin importar acentos ni mayúsculas), o "". */
export const matchZone = (state: string, municipality: string, locality: string): string => {
	const wanted = plain(locality);
	return (wanted && zonesOf(state, municipality).find((z) => plain(z) === wanted)) || "";
};

/** Clave de la zona de una dirección: "Estado|Municipio" o "Estado|Municipio|Localidad" (la misma que calcula la base). */
export const zoneKeyOf = (p: Pick<AddressParts, "state" | "municipality" | "zone">): string | null =>
	p.state && p.municipality
		? `${p.state}|${p.municipality}${p.zone && zonesOf(p.state, p.municipality).includes(p.zone) ? `|${p.zone}` : ""}`
		: null;

/** "Estado|Municipio[|Localidad]" → partes; `zone` vacío en la zona base. */
export const splitZoneKey = (key: string) => {
	const [state = "", municipality = "", zone = ""] = key.split("|");
	return { state, municipality, zone };
};

/** Nombre corto de una zona para mostrar: "Tuxpan" (zona base) o "Coamiles, Tuxpan" (foránea). */
export const zoneLabel = (key: string): string => {
	const { municipality, zone } = splitZoneKey(key);
	return zone ? `${zone}, ${municipality}` : municipality;
};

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
export type AddressField = "postalCode" | "state" | "municipality" | "locality" | "zone" | "street" | "extNumber";

/** Problemas de la dirección por campo, para mostrarlos bajo cada uno. Vacío = dirección válida. */
export const validateAddressFields = (p: AddressParts): Partial<Record<AddressField, string>> => {
	const errors: Partial<Record<AddressField, string>> = {};
	if (!/^\d{5}$/.test(p.postalCode.trim())) errors.postalCode = "El código postal debe tener 5 dígitos.";
	if (!p.state) errors.state = "Elige el estado.";
	if (!municipalitiesOf(p.state).includes(p.municipality)) errors.municipality = "Elige el municipio.";
	if (p.zone && !zonesOf(p.state, p.municipality).includes(p.zone)) errors.zone = "Elige la zona de entrega.";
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

/** Resultado de la geocodificación inversa del teléfono (forma de `Location.reverseGeocodeAsync`). */
export interface GeocodedPlace {
	postalCode?: string | null;
	street?: string | null;
	streetNumber?: string | null;
	/** Colonia o barrio. */
	district?: string | null;
	/** Nombre del lugar (a veces la colonia, a veces "calle número"). */
	name?: string | null;
	/** Municipio (en México suele venir aquí). */
	subregion?: string | null;
	city?: string | null;
	region?: string | null;
}

/**
 * Campos de dirección que se pueden rellenar con un lugar geocodificado. Se confía en el código postal (el catálogo
 * SEPOMEX da estado, municipio y colonias); la geocodificación en zonas rurales suele traer la calle y la colonia mal
 * o vacías, así que solo se usan si encajan con el catálogo. Todo queda editable.
 */
export const partsFromPlace = (place: GeocodedPlace): Partial<AddressParts> => {
	const fill: Partial<AddressParts> = {};
	const postal = (place.postalCode ?? "").trim();
	const found = lookupPostalCode(postal);
	if (found) {
		fill.postalCode = postal;
		fill.state = found.state;
		fill.municipality = found.municipality;
		const wanted = [place.district, place.name].map((v) => plain(v ?? "")).filter(Boolean);
		const locality = found.localities.find((l) => wanted.includes(plain(l)));
		if (locality) {
			fill.locality = locality;
			fill.zone = matchZone(found.state, found.municipality, locality);
		}
	} else {
		const state = STATE_NAMES.find((s) => plain(s) === plain(place.region ?? ""));
		if (state) {
			fill.state = state;
			const municipality = municipalitiesOf(state).find((m) =>
				[place.subregion, place.city].some((v) => !!v && plain(v) === plain(m)),
			);
			if (municipality) fill.municipality = municipality;
		}
	}
	const street = (place.street ?? "").trim();
	if (street) fill.street = street;
	const number = (place.streetNumber ?? "").trim();
	if (/^\d{1,6}[A-Za-z]?$/.test(number)) fill.extNumber = number;
	return fill;
};

/**
 * Mezcla lo detectado con lo que el usuario ya capturó: solo se llenan campos vacíos. Si ya eligió otro estado o
 * municipio, no se le cambia la zona (solo se completan calle y número).
 */
export const mergeDetected = (current: AddressParts, detected: Partial<AddressParts>): AddressParts => {
	const sameZone =
		!current.state ||
		!current.municipality ||
		(detected.state === current.state && detected.municipality === current.municipality);
	const geo: (keyof AddressParts)[] = ["state", "municipality", "locality", "zone", "postalCode"];
	const next = { ...current };
	for (const [key, value] of Object.entries(detected) as [keyof AddressParts, string][]) {
		if (!value || next[key]) continue;
		if (geo.includes(key) && !sameZone) continue;
		// Con municipio ya elegido, la ubicación del teléfono no cambia la zona (de ella sale el precio del envío).
		if (key === "zone" && current.municipality) continue;
		next[key] = value;
	}
	return next;
};
