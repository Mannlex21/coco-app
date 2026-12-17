import { File } from "expo-file-system";
import { PDFDocument } from "pdf-lib";

/** Lo que se sabe de un PDF elegido: protegido (no se acepta), sus páginas, o nada si no se pudo leer. */
export const inspectPdf = async (uri: string): Promise<{ protected: boolean; pages?: number }> => {
	try {
		const bytes = uri.startsWith("file://") ? await new File(uri).arrayBuffer() : await (await fetch(uri)).arrayBuffer();
		const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
		if (doc.isEncrypted) return { protected: true };
		const pages = doc.getPageCount();
		return { protected: false, pages: pages > 0 ? pages : undefined };
	} catch {
		return { protected: false };
	}
};
