// En la web no se escanea: se escribe el código (o la cámara del teléfono abre el enlace del QR).
export const CodeScanner = (_props: { parse: (data: string) => string | null; onCode: (code: string) => void; hint: string }) => null;
