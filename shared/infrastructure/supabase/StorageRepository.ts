import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { SupabaseClient } from "@supabase/supabase-js";
import {
	GENERIC_UPLOAD_ERROR,
	ImageUploadError,
	checkAttachment,
	detectImageType,
	extensionFor,
	shrinkSize,
	translateUploadError,
	validateImage,
	type MediaBucket,
} from "./imageRules";

// 1. Definimos los actores principales
export type EntityType = "customers" | "drivers" | "merchants";

export interface UploadResult {
	url: string | null;
	/** Mensaje en español listo para mostrar (tamaño, formato o fallo de la subida). */
	error: string | null;
}

// Público: logos, portadas, fotos de producto, avatares, vehículos.
const BUCKET: MediaBucket = "coco-media";
// Privado: comprobantes de depósito/devolución y evidencias de inasistencia (se leen con URL firmada).
const PRIVATE_BUCKET: MediaBucket = "coco-private";
const SIGNED_URL_SECONDS = 300;

interface LocalImage {
	body: ArrayBuffer;
	type: string;
}

// Se suben los bytes: el FormData de React Native ({ uri, name, type }) ya no lo
// acepta el fetch de Expo ("Unsupported FormDataPart implementation").
// Los archivos locales se leen con expo-file-system: el fetch de React Native decodifica dos veces la ruta
// y en Expo Go (carpeta «%40usuario%2Fapp», ya codificada) responde «File not found» en vez de la imagen.
const readBytes = async (uri: string) =>
	uri.startsWith("file://") ? await new File(uri).arrayBuffer() : await (await fetch(uri)).arrayBuffer();

const typeOf = (body: ArrayBuffer) => detectImageType(new Uint8Array(body, 0, Math.min(body.byteLength, 16)));

/** Copia reducida de una foto grande. null si ya es chica o no se pudo reducir: entonces se sube la original. */
async function shrinkImage(uri: string, type: string, bucket: MediaBucket): Promise<string | null> {
	try {
		const original = await ImageManipulator.manipulate(uri).renderAsync();
		const size = shrinkSize(original.width, original.height, bucket);
		if (!size) return null;
		const resized = await ImageManipulator.manipulate(original).resize(size).renderAsync();
		// PNG y WebP conservan su formato para no perder la transparencia de un logo.
		const format = type === "image/png" ? SaveFormat.PNG : type === "image/webp" ? SaveFormat.WEBP : SaveFormat.JPEG;
		return (await resized.saveAsync({ format, compress: 0.7 })).uri;
	} catch (err) {
		console.warn("No se pudo reducir la imagen:", err);
		return null;
	}
}

export class StorageRepository {
	constructor(private readonly supabase: SupabaseClient) {}

	/** Borra todos los archivos de una carpeta (ej. el logo de un negocio). */
	async deleteFolder(
		entity: EntityType,
		entityId: string,
		subPath: string[] = [],
	): Promise<void> {
		const folder = [entity, entityId, ...subPath].join("/");
		const { data, error } = await this.supabase.storage
			.from(BUCKET)
			.list(folder);
		if (error || !data?.length) return;
		await this.supabase.storage
			.from(BUCKET)
			.remove(data.map((f) => `${folder}/${f.name}`));
	}

	/**
	 * Revisa, sin subirla, si una imagen pública (logo, portada, producto, avatar) cumple tamaño y formato.
	 * Devuelve el aviso en español o null. Sirve para avisar antes de guardar el resto del formulario.
	 */
	async checkImage(fileUri: string): Promise<string | null> {
		try {
			await this.readImage(fileUri, BUCKET);
			return null;
		} catch (err: any) {
			return err instanceof ImageUploadError ? err.message : GENERIC_UPLOAD_ERROR;
		}
	}

	/**
	 * Copia a nuestro almacenamiento una imagen que vive en otro sitio (la foto de la cuenta de Google). Devuelve la URL nueva, o
	 * null si la imagen ya es nuestra, no es una URL o la copia falló (se reintenta en el siguiente inicio de sesión).
	 */
	async adoptRemoteImage(url: string, entity: EntityType, entityId: string, subPath: string[], customFileName?: string): Promise<string | null> {
		if (!/^https?:\/\//i.test(url)) return null;
		const own = this.supabase.storage.from(BUCKET).getPublicUrl("").data.publicUrl;
		if (url.startsWith(own)) return null;
		// Google entrega la foto en 96 px: se pide más grande.
		const source = /googleusercontent\.com/.test(url) ? url.replace(/=s\d+(-c)?$/, "=s400-c") : url;
		const result = await this.uploadImage(source, entity, entityId, subPath, customFileName);
		return result.url;
	}

	/**
	 * Sube un archivo organizándolo por Entidad > ID > Subcarpetas
	 * @param fileUri - URI local de la imagen
	 * @param entity - 'customers' | 'drivers' | 'merchants'
	 * @param entityId - El ID del usuario, repartidor o negocio
	 * @param subPath - Segmentos internos (ej. ['products', 'prod_123'] o ['logo'])
	 */
	async uploadImage(
		fileUri: string,
		entity: EntityType,
		entityId: string,
		subPath: string[] = [],
		customFileName?: string,
	): Promise<UploadResult> {
		try {
			const fullPath = await this.upload(BUCKET, fileUri, [entity, entityId, ...subPath], customFileName);
			const { data } = this.supabase.storage.from(BUCKET).getPublicUrl(fullPath);
			// Con nombre fijo se sobrescribe: sin esto la dirección no cambia y los teléfonos siguen con la foto vieja.
			return { url: customFileName ? `${data.publicUrl}?v=${Date.now()}` : data.publicUrl, error: null };
		} catch (err: any) {
			return { url: null, error: err instanceof ImageUploadError ? err.message : GENERIC_UPLOAD_ERROR };
		}
	}

	/**
	 * Sube un comprobante o evidencia al bucket privado. Devuelve en `url` la RUTA del archivo
	 * (no una URL pública): se guarda tal cual y se firma al mostrarla con `resolvePrivateUrl`.
	 */
	async uploadPrivateImage(
		fileUri: string,
		entity: EntityType,
		entityId: string,
		subPath: string[],
		customFileName?: string,
	): Promise<UploadResult> {
		try {
			const fullPath = await this.upload(PRIVATE_BUCKET, fileUri, [entity, entityId, ...subPath], customFileName);
			return { url: fullPath, error: null };
		} catch (err: any) {
			return { url: null, error: err instanceof ImageUploadError ? err.message : GENERIC_UPLOAD_ERROR };
		}
	}

	/** Adjunto de un pedido (PDF o imagen) en la carpeta privada del cliente. Devuelve la RUTA. */
	async uploadAttachment(fileUri: string, userId: string, folderId: string): Promise<UploadResult> {
		try {
			const body = fileUri.startsWith("file://")
				? await new File(fileUri).arrayBuffer()
				: await (await fetch(fileUri)).arrayBuffer();
			const checked = checkAttachment(new Uint8Array(body, 0, Math.min(body.byteLength, 16)), body.byteLength);
			if ("error" in checked) return { url: null, error: checked.error };
			// «item.» marca los archivos por renglón; las apps anteriores suben «file.» (uno para todo el pedido).
			const path = `customers/${userId}/attachments/${folderId}/item.${extensionFor(checked.type)}`;
			const { error } = await this.supabase.storage
				.from(PRIVATE_BUCKET)
				.upload(path, body, { contentType: checked.type });
			// 409: un reintento del mismo archivo (la carpeta es propia de cada adjunto).
			if (error && (error as { statusCode?: string }).statusCode !== "409") throw error;
			return { url: path, error: null };
		} catch (err) {
			console.error("Error al subir el adjunto:", err);
			return { url: null, error: "No se pudo subir el archivo. Inténtalo de nuevo." };
		}
	}

	/**
	 * URL para mostrar un archivo guardado con `uploadPrivateImage`. Acepta también las URLs públicas
	 * antiguas (filas anteriores al bucket privado) y las devuelve tal cual. null si no hay permiso.
	 */
	async resolvePrivateUrl(ref: string): Promise<string | null> {
		if (/^https?:\/\//i.test(ref)) return ref;
		const { data, error } = await this.supabase.storage
			.from(PRIVATE_BUCKET)
			.createSignedUrl(ref, SIGNED_URL_SECONDS);
		return error ? null : data.signedUrl;
	}

	/** Lee la imagen local, la reduce si es grande y valida tipo real (por sus bytes) y tamaño según el bucket destino. */
	private async readImage(fileUri: string, bucket: MediaBucket): Promise<LocalImage> {
		let body = await readBytes(fileUri);
		let type = typeOf(body);
		const smaller = type && (await shrinkImage(fileUri, type, bucket));
		if (smaller) {
			body = await readBytes(smaller);
			type = typeOf(body);
		}
		const problem = validateImage(body.byteLength, type, bucket);
		if (problem) {
			if (__DEV__) {
				const head = Array.from(new Uint8Array(body, 0, Math.min(body.byteLength, 16)), (b) => b.toString(16).padStart(2, "0")).join(" ");
				console.warn(`Imagen rechazada (${bucket}): ${problem} uri=${fileUri} bytes=${body.byteLength} cabecera=${head}`);
			}
			throw new ImageUploadError(problem);
		}
		return { body, type: type! };
	}

	private async upload(
		bucket: MediaBucket,
		fileUri: string,
		folder: string[],
		customFileName?: string,
	): Promise<string> {
		const { body, type } = await this.readImage(fileUri, bucket);
		const fileExt = extensionFor(type);
		// Si mandas un nombre fijo, lo usamos. Si no, usamos el timestamp.
		const nameToUse = customFileName
			? `${customFileName}.${fileExt}`
			: `img_${Date.now()}.${fileExt}`;
		const fullPath = [...folder, nameToUse].join("/");

		const { error } = await this.supabase.storage
			.from(bucket)
			// En el bucket privado no se sobrescribe: un comprobante enviado no cambia.
			.upload(fullPath, body, { contentType: type, upsert: bucket === BUCKET });
		if (error) {
			console.error("Error al subir imagen:", error);
			throw new ImageUploadError(translateUploadError(error, body.byteLength, bucket));
		}
		return fullPath;
	}
}
