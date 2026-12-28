// Reglas de subida de imágenes de shared (StorageRepository): tipo real, tamaño y traducción de errores.
import {
	shrinkSize,
	coverCrop,
	GENERIC_UPLOAD_ERROR,
	IMAGE_RULES,
	detectImageType,
	translateUploadError,
	validateImage,
} from "@coco/shared/infrastructure/supabase/imageRules";

const bytes = (...parts: (number[] | string)[]) =>
	new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

const MiB = 1024 * 1024;

describe("detectImageType", () => {
	it("reconoce el tipo por los bytes, no por la extensión", () => {
		expect(detectImageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
		expect(detectImageType(bytes([0x89], "PNG\r\n\x1a\n"))).toBe("image/png");
		expect(detectImageType(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 "))).toBe("image/webp");
		expect(detectImageType(bytes([0, 0, 0, 0x18], "ftypheic"))).toBe("image/heic");
		expect(detectImageType(bytes([0, 0, 0, 0x18], "ftypmif1"))).toBe("image/heif");
	});

	it("devuelve null para GIF, PDF o archivos vacíos", () => {
		expect(detectImageType(bytes("GIF89a"))).toBeNull();
		expect(detectImageType(bytes("%PDF-1.7"))).toBeNull();
		expect(detectImageType(new Uint8Array())).toBeNull();
	});
});

describe("validateImage", () => {
	it("acepta justo el límite y rechaza 1 byte más (público: 2 MB)", () => {
		expect(validateImage(2 * MiB, "image/jpeg", "coco-media")).toBeNull();
		expect(validateImage(2 * MiB + 1, "image/jpeg", "coco-media")).toBe(
			"La imagen pesa 2.1 MB; el máximo es 2 MB.",
		);
		expect(validateImage(5.5 * MiB, "image/png", "coco-media")).toBe("La imagen pesa 5.5 MB; el máximo es 2 MB.");
	});

	it("privado: 10 MB y admite HEIC", () => {
		expect(validateImage(10 * MiB, "image/heic", "coco-private")).toBeNull();
		expect(validateImage(10 * MiB + 1, "image/heic", "coco-private")).toBe(
			"La imagen pesa 10.1 MB; el máximo es 10 MB.",
		);
	});

	it("rechaza formatos que el bucket no permite", () => {
		expect(validateImage(1000, "image/heic", "coco-media")).toBe("Solo se aceptan imágenes JPG, PNG o WebP.");
		expect(validateImage(1000, null, "coco-media")).toBe("Solo se aceptan imágenes JPG, PNG o WebP.");
		expect(validateImage(1000, null, "coco-private")).toBe("Solo se aceptan imágenes JPG, PNG, WebP o HEIC.");
	});

	it("los límites reflejan storage.buckets", () => {
		expect(IMAGE_RULES["coco-media"].maxBytes).toBe(2097152);
		expect(IMAGE_RULES["coco-private"].maxBytes).toBe(10485760);
	});
});

describe("translateUploadError", () => {
	it("traduce el rechazo por tamaño del servidor", () => {
		const err = { message: "The object exceeded the maximum allowed size", statusCode: "413" };
		expect(translateUploadError(err, 3 * MiB, "coco-media")).toBe("La imagen pesa 3 MB; el máximo es 2 MB.");
	});

	it("traduce el rechazo por tipo del servidor", () => {
		const err = { message: "mime type image/gif is not supported", statusCode: "415" };
		expect(translateUploadError(err, 1000, "coco-media")).toBe("Solo se aceptan imágenes JPG, PNG o WebP.");
	});

	it("cualquier otro error queda en un aviso genérico en español", () => {
		expect(translateUploadError(new Error("new row violates row-level security policy"), 1000, "coco-media")).toBe(
			GENERIC_UPLOAD_ERROR,
		);
		expect(translateUploadError(undefined, 0, "coco-private")).toBe(GENERIC_UPLOAD_ERROR);
	});
});

test("reduce solo las fotos grandes, por su lado mayor", () => {
	expect(shrinkSize(4000, 3000, "coco-media")).toEqual({ width: 1280 });
	expect(shrinkSize(1000, 2400, "coco-private")).toEqual({ height: 1600 });
	expect(shrinkSize(1280, 1280, "coco-media")).toBeNull();
});

test("coverCrop recorta al centro cualquier foto a la proporción del banner", () => {
	expect(coverCrop(3000, 3000, 960 / 408)).toEqual({ originX: 0, originY: 862, width: 3000, height: 1275 });
	expect(coverCrop(4000, 1000, 960 / 408)).toEqual({ originX: 823, originY: 0, width: 2353, height: 1000 });
	expect(coverCrop(500, 500, 960 / 408)).toEqual({ originX: 0, originY: 143, width: 500, height: 213 });
});
