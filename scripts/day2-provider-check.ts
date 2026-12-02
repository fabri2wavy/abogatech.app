// Comprobación explícita del proveedor; no consulta Supabase ni envía documentos reales.
import { writeFile } from "node:fs/promises";
import { consultarGroq, extraerTextoPdf, AsistenteError } from "../infrastructure/services/asistente";
import { pdfDePrueba } from "../tests/fixtures/pdf.mjs";

async function main() {
  process.loadEnvFile(".env");
  const results: Record<string, unknown> = { scope: "Proveedor aislado, sin sesión de usuario ni datos de firmas; NO equivale a QA end-to-end" };
  if (!process.env.GROQ_API_KEY) results.configuration = "BLOQUEADA: proveedor no configurado";
  else {
    try {
      const response = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        signal: AbortSignal.timeout(15_000),
      });
      const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
      const body = response.ok ? await response.json() : null;
      results.model = { http: response.status, configuredModelAvailable: !!body?.data?.some((item: { id: string }) => item.id === model) };
      const chat = await consultarGroq([{ role: "user", content: "Prueba técnica sin datos personales. Responde exactamente D2A_OK." }]);
      results.chat = { responseReceived: true, expectedMarker: chat.includes("D2A_OK") };
      const text = await extraerTextoPdf(pdfDePrueba().toString("base64"));
      const analysis = await consultarGroq([{ role: "user", content: "Indica el código que comienza por D2A en este texto extraído de un PDF de prueba: " + text }]);
      results.pdf = { actualTextExtracted: text.includes("D2A-742"), providerReadContent: analysis.includes("D2A-742") };
    } catch (error) {
      results.error = error instanceof AsistenteError ? { status: error.status, message: error.message } : { name: error instanceof Error ? error.name : "Error" };
      process.exitCode = 1;
    }
  }
  await writeFile(process.argv[2] || "reports/day2/provider.json", JSON.stringify(results, null, 2) + "\n");
  console.log(JSON.stringify(results, null, 2));
}
void main();
