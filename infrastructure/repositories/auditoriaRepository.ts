"use server";
import { serverContext } from "../backend/server";
import { list, profiles } from "../backend/data";
import { fullName, message } from "../backend/context";
import type { AuditoriaLog } from "@/domain/entities/AuditoriaLog";
import type { RepositoryResponse } from "@/domain/types/RepositoryResponse";
import {
  extraerCambiosAuditoria,
  resumirAuditoria,
  traducirEntidadAuditoria,
} from "@/domain/validation/auditoria";

export type CreateAuditoriaLogDTO = Omit<
  AuditoriaLog,
  "id" | "creado_en" | "usuario_id"
>;

const ACCIONES_AUDITORIA: Record<string, string> = {
  insert: "CREAR",
  update: "EDITAR",
  delete: "ELIMINAR",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function obtenerLogs(): Promise<
  RepositoryResponse<AuditoriaLog[]>
> {
  try {
    const { db, ctx } = await serverContext();
    const rows = (await list(db, ctx, "audit_logs")).sort((a, b) =>
      b.created_at.localeCompare(a.created_at),
    );
    const actorIds = rows.flatMap((r) =>
      r.actor_user_id ? [r.actor_user_id] : [],
    );
    const actorProfiles = await profiles(db, actorIds);

    return {
      data: rows.map((r) => {
        const accion = ACCIONES_AUDITORIA[r.accion] ?? r.accion;
        const anteriores = asRecord(r.datos_anteriores);
        const nuevos = asRecord(r.datos_nuevos);
        const cambios = extraerCambiosAuditoria(accion, anteriores, nuevos);
        const perfil = r.actor_user_id
          ? actorProfiles.get(r.actor_user_id)
          : undefined;
        const nombreCompleto = perfil ? fullName(perfil) : "";
        const usuarioNombre = !r.actor_user_id
          ? "Sistema"
          : nombreCompleto || `Usuario ${r.actor_user_id.slice(0, 8)}`;

        return {
          id: r.id,
          usuario_id: r.actor_user_id ?? "",
          usuario_nombre: usuarioNombre,
          accion,
          entidad: r.entidad,
          entidad_legible: traducirEntidadAuditoria(r.entidad),
          resumen: resumirAuditoria(accion, anteriores, nuevos, cambios),
          cambios,
          entidad_id: r.entidad_id ?? "",
          detalles: { anteriores: r.datos_anteriores, nuevos: r.datos_nuevos },
          creado_en: r.created_at,
        };
      }),
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}
