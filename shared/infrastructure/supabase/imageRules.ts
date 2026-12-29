// Reglas de las imágenes que se suben a Storage. Reflejan `storage.buckets` (no las cambies sin
// cambiar el bucket): el servidor vuelve a validar, esto solo da el aviso antes y en español.
// Lógica pura (sin Supabase ni React Native) para poder probarla con jest.

export type MediaBucket = "coco-media" | "coco-private";

const MiB = 1024 * 1024;

export const IMAGE_RULES: Record<MediaBucket, { maxBytes: number; types: readonly string[]; typesLabel: string }> = {
	// Público: logos, portadas, fotos de producto y avatares.
	"coco-media": {
		maxBytes: 2 * MiB,
		types: ["image/jpeg", "image/png", "image/webp"],
		typesLabel: "JPG, PNG o WebP",
	},
	// Privado: comprobantes y evidencias.
	"coco-private": {
		maxBytes: 10 * MiB,
		types: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"],
		typesLabel: "JPG, PNG, WebP o HEIC",
	},
};

// Lado mayor con el que se sube una foto: de sobra para verla en tableta (público) y para leer un comprobante (privado).
export const MAX_SIDE: Record<MediaBucket, number> = { "coco-media": 1280, "coco-private": 1600 };

/** Medida a la que hay que reducir (solo el lado mayor; el otro sale en proporción). null si ya cabe. */
export function shrinkSize(width: number, height: number, bucket: MediaBucket): { width: number } | { height: number } | null {
	const max = MAX_SIDE[bucket];
	if (Math.max(width, height) <= max) return null;
	return width >= height ? { width: max } : { height: max };
}

const EXTENSION: Record<string, string> = {
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
	"image/heic": "heic",
	"image/heif": "heif",
	"application/pdf": "pdf",
};

export const extensionFor = (type: string) => EXTENSION[type] ?? "bin";

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** Tipo real del archivo por sus primeros bytes (no por la extensión). null si no es una imagen reconocida. */
export function detectImageType(bytes: Uint8Array): string | null {
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
	if (bytes.length >= 8 && ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
	if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
	if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
		const brand = ascii(bytes, 8, 12);
		if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic";
		if (["mif1", "msf1"].includes(brand)) return "image/heif";
	}
	return null;
}

const mb = (bytes: number) => {
	// Hacia arriba a un decimal: 2 MiB + 1 byte no debe leerse «pesa 2 MB; el máximo es 2 MB».
	const value = Math.ceil((bytes / MiB) * 10) / 10;
	return Number.isInteger(value) ? String(value) : value.toFixed(1);
};

export const tooLargeMessage = (size: number, bucket: MediaBucket) =>
	`La imagen pesa ${mb(size)} MB; el máximo es ${mb(IMAGE_RULES[bucket].maxBytes)} MB.`;

export const badTypeMessage = (bucket: MediaBucket) => `Solo se aceptan imágenes ${IMAGE_RULES[bucket].typesLabel}.`;

export const GENERIC_UPLOAD_ERROR = "No se pudo subir la imagen. Inténtalo de nuevo.";

/** Aviso en español si el archivo no cabe en el bucket; null si se puede subir. */
export function validateImage(size: number, type: string | null, bucket: MediaBucket): string | null {
	const rules = IMAGE_RULES[bucket];
	if (!type || !rules.types.includes(type)) return badTypeMessage(bucket);
	if (size > rules.maxBytes) return tooLargeMessage(size, bucket);
	return null;
}

/** Traduce el rechazo crudo de Storage (en inglés) al mismo aviso que da la validación local. */
export function translateUploadError(err: unknown, size: number, bucket: MediaBucket): string {
	const e = (err ?? {}) as { message?: unknown; statusCode?: unknown; status?: unknown };
	const message = typeof e.message === "string" ? e.message : "";
	const code = String(e.statusCode ?? e.status ?? "");
	if (code === "413" || /maximum allowed size|too large|payload too large/i.test(message)) {
		return tooLargeMessage(Math.max(size, IMAGE_RULES[bucket].maxBytes + 1), bucket);
	}
	if (code === "415" || /mime type|invalid_mime_type/i.test(message)) return badTypeMessage(bucket);
	return GENERIC_UPLOAD_ERROR;
}

/** Error de subida de imagen con un mensaje ya listo para mostrar al usuario. */
export class ImageUploadError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ImageUploadError";
	}
}

// Adjuntos del cliente (receta, archivo a imprimir): PDF o imagen, mas chicos que un comprobante porque
// se acumulan hasta 7 dias despues de cerrado el pedido.
export const ATTACHMENT_MAX_BYTES = 5 * MiB;

/** Tipo del adjunto por sus primeros bytes, o el aviso en español si no se puede subir. */
export function checkAttachment(bytes: Uint8Array, size: number): { type: string } | { error: string } {
	const isPdf = bytes.length >= 4 && ascii(bytes, 0, 4) === "%PDF";
	const type = isPdf ? "application/pdf" : detectImageType(bytes);
	if (!type) return { error: "Adjunta un PDF o una imagen." };
	if (size > ATTACHMENT_MAX_BYTES) return { error: `El archivo pesa ${mb(size)} MB; el máximo es 5 MB.` };
	return { type };
}

/** Recorte centrado más grande con la proporción dada: así cualquier foto sirve para un banner. */
export function coverCrop(width: number, height: number, ratio: number) {
	const w = Math.min(width, Math.round(height * ratio));
	const h = Math.min(height, Math.round(width / ratio));
	return { originX: Math.floor((width - w) / 2), originY: Math.floor((height - h) / 2), width: w, height: h };
}
