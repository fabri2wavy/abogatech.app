const MAX_PDF_BYTES = 5 * 1024 * 1024;
export const MAX_REQUEST_BYTES = 8 * 1024 * 1024;

export class AsistenteError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

export async function leerSolicitudAsistente(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new AsistenteError("Envía la consulta como JSON.", 415);
  }
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_BYTES) {
    throw new AsistenteError("La solicitud supera el límite permitido.", 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new AsistenteError("La consulta está vacía.", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new AsistenteError("La solicitud supera el límite permitido.", 413);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch { throw new AsistenteError("La consulta no contiene un objeto JSON válido.", 400); }
}

export async function extraerTextoPdf(archivo: string): Promise<string> {
  if (archivo.length > Math.ceil(MAX_PDF_BYTES * 4 / 3) + 4) {
    throw new AsistenteError("El PDF supera el límite de 5 MB.", 413);
  }
  // Validación lineal: una expresión con grupos repetidos agota la pila con PDFs grandes.
  if (!archivo || archivo.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(archivo) || !/^[^=]*={0,2}$/.test(archivo)) {
    throw new AsistenteError("El archivo adjunto no es válido.", 400);
  }
  const buffer = Buffer.from(archivo, "base64");
  if (buffer.byteLength > MAX_PDF_BYTES) throw new AsistenteError("El PDF supera el límite de 5 MB.", 413);
  if (buffer.subarray(0, 5).toString() !== "%PDF-") throw new AsistenteError("El archivo adjunto no es un PDF válido.", 400);
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  let texto: string;
  try {
    texto = (await parser.getText({ pageJoiner: "" })).text.trim();
  } catch {
    throw new AsistenteError("No se pudo leer el PDF. Comprueba que no esté dañado ni protegido con contraseña.", 422);
  } finally { await parser.destroy(); }
  if (!texto) throw new AsistenteError("El PDF no contiene texto extraíble. Si es un escaneo, conviértelo con OCR antes de adjuntarlo.", 422);
  if (texto.length > 100_000) throw new AsistenteError("El documento es demasiado extenso. Adjunta solo las páginas que quieras analizar.", 413);
  return texto;
}

export type MensajeGroq = { role: "system" | "user" | "assistant"; content: string };
export async function consultarGroq(messages: MensajeGroq[], fetcher: typeof fetch = fetch): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new AsistenteError("El asistente no está configurado.", 503);
  try {
    const response = await fetcher("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.GROQ_MODEL || "openai/gpt-oss-120b", messages }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new AsistenteError(response.status === 429
      ? "Se alcanzó el límite de solicitudes de Groq. Intenta nuevamente en unos momentos."
      : "No se pudo obtener una respuesta de Groq. Revisa la clave y el modelo configurados en el servidor.", response.status === 429 ? 429 : 502);
    const completion = await response.json();
    const respuesta = completion?.choices?.[0]?.message?.content;
    if (typeof respuesta !== "string" || !respuesta.trim()) throw new AsistenteError("Groq devolvió una respuesta vacía.", 502);
    return respuesta;
  } catch (error) {
    if (error instanceof AsistenteError) throw error;
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new AsistenteError("Groq excedió el tiempo de espera. Intenta nuevamente.", 504);
    }
    throw new AsistenteError("No se pudo conectar con Groq o interpretar su respuesta.", 502);
  }
}
