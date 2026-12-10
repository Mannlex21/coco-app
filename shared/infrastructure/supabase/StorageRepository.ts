import { SupabaseClient } from "@supabase/supabase-js";

// 1. Definimos los actores principales
export type EntityType = "customers" | "drivers" | "merchants";

export interface UploadResult {
	url: string | null;
	error: string | null;
}

// Público: logos, portadas, fotos de producto, avatares, vehículos.
const BUCKET = "coco-media";
// Privado: comprobantes de depósito/devolución y evidencias de inasistencia (se leen con URL firmada).
const PRIVATE_BUCKET = "coco-private";
const SIGNED_URL_SECONDS = 300;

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
			return { url: data.publicUrl, error: null };
		} catch (err: any) {
			return { url: null, error: err.message ?? "Error en la carga de imagen" };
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
			return { url: null, error: err.message ?? "Error en la carga de imagen" };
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

	private async upload(
		bucket: string,
		fileUri: string,
		folder: string[],
		customFileName?: string,
	): Promise<string> {
		const fileExt = fileUri.split(".").pop()?.toLowerCase() ?? "jpg";
		// Si mandas un nombre fijo, lo usamos. Si no, usamos el timestamp.
		const nameToUse = customFileName
			? `${customFileName}.${fileExt}`
			: `img_${Date.now()}.${fileExt}`;
		const fullPath = [...folder, nameToUse].join("/");

		// Se suben los bytes: el FormData de React Native ({ uri, name, type }) ya no lo
		// acepta el fetch de Expo ("Unsupported FormDataPart implementation").
		const contentType = `image/${fileExt === "jpg" ? "jpeg" : fileExt}`;
		const body = await (await fetch(fileUri)).arrayBuffer();

		const { error } = await this.supabase.storage
			.from(bucket)
			.upload(fullPath, body, { contentType, upsert: true });
		if (error) throw error;
		return fullPath;
	}
}
