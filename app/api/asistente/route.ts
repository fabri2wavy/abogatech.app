import { NextResponse } from "next/server";
import { serverContext } from "@/infrastructure/backend/server";
import { requireRole } from "@/infrastructure/backend/context";

import { AsistenteError, leerSolicitudAsistente, extraerTextoPdf, consultarGroq } from "@/infrastructure/services/asistente";

export const runtime = "nodejs";

const MAX_HISTORY_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 8_000;

type ChatMessage = { role: "user" | "assistant"; content: string };

function isChatHistory(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(-MAX_HISTORY_MESSAGES)
    .filter(
      (item): item is ChatMessage =>
        !!item &&
        typeof item === "object" &&
        ((item as ChatMessage).role === "user" ||
          (item as ChatMessage).role === "assistant") &&
        typeof (item as ChatMessage).content === "string" &&
        (item as ChatMessage).content.length <= MAX_MESSAGE_CHARS,
    );
}

export async function POST(request: Request) {
  let session;
  try {
    session = await serverContext();
    requireRole(session.ctx, ["admin", "asociado_senior", "abogado"]);
  } catch {
    return NextResponse.json(
      { error: "Sesión, firma o suscripción sin acceso al asistente." },
      { status: 403 },
    );
  }
  try {
    const { db: supabase, ctx } = session;
    const abogadoId = ctx.userId;
    const body = await leerSolicitudAsistente(request);
    const { pregunta, archivo } = body;
    const history = isChatHistory(body.historial);
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      console.error("Falta configurar GROQ_API_KEY en el servidor.");
      return NextResponse.json(
        { error: "El asistente no está configurado." },
        { status: 503 },
      );
    }

    if (
      typeof abogadoId !== "string" ||
      !abogadoId.trim() ||
      (pregunta != null && typeof pregunta !== "string") ||
      (archivo != null && typeof archivo !== "string") ||
      (!(typeof pregunta === "string" && pregunta.trim()) && !archivo) ||
      (typeof pregunta === "string" && pregunta.length > MAX_MESSAGE_CHARS)
    ) {
      return NextResponse.json(
        { error: "Envía una consulta o un PDF válido." },
        { status: 400 },
      );
    }

    const textoDocumento = archivo ? await extraerTextoPdf(archivo as string) : "";

    const { data: perfilAbogado, error: errorPerfil } = await supabase
      .from("profiles")
      .select("nombres, apellido_paterno")
      .eq("id", abogadoId)
      .single();

    if (errorPerfil) {
      return NextResponse.json(
        { error: "No se pudo cargar el perfil para el asistente." },
        { status: 500 },
      );
    }

    const nombreDoctor = perfilAbogado
      ? `${perfilAbogado.nombres} ${perfilAbogado.apellido_paterno}`
      : "Abogado";

    const { data: misExpedientes, error: errorExpedientes } = await supabase
      .from("cases")
      .select(
        `
        numero_caso,
        titulo,
        estado,
        cliente:clients!cases_client_same_firm_fk (nombres, apellido_paterno)
      `,
      )
      .eq("firm_id", ctx.firmId)
      .limit(10);

    if (errorExpedientes) {
      return NextResponse.json(
        { error: "No se pudo cargar el contexto del asistente." },
        { status: 500 },
      );
    }

    const systemPrompt = `
      Eres el asistente de inteligencia artificial de ABOGATECH, una plataforma de gestión legal.
      
      CONTEXTO CRÍTICO:
      Estás hablando en privado con el Dr. ${nombreDoctor}. 
      
      REGLA DE SALUDO: 
      Si el usuario te dice "Hola", "Buenos días", o cualquier saludo inicial, TU PRIMERA FRASE DEBE SER: "Hola Doctor ${nombreDoctor}." 
      
      BASE DE DATOS EN TIEMPO REAL:
      Estos son los expedientes que el Dr. ${nombreDoctor} puede consultar en su firma activa:
      ${JSON.stringify(misExpedientes || [])}
      
      INSTRUCCIONES MULTIMODALES:
      Si el usuario adjunta un documento, prioriza el análisis de ese texto legal.
    `;

    const respuesta = await consultarGroq([
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: ((typeof pregunta === "string" ? pregunta.trim() : "") || "Analiza el documento adjunto.") + (textoDocumento ? `\n\nTexto del PDF adjunto:\n${textoDocumento}` : "") },
    ]);
    return NextResponse.json({ respuesta });
  } catch (error) {
    if (error instanceof AsistenteError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error(
      "Falla crítica en el endpoint del asistente:",
      error instanceof Error ? error.name : "Error desconocido",
    );
    return NextResponse.json(
      { error: "Fallo el procesamiento." },
      { status: 500 },
    );
  }
}
