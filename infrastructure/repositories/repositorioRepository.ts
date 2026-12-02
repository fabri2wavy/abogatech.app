import { browserContext } from "../backend/browser";
import { check, fullName, requireRole } from "../backend/context";
import { profiles } from "../backend/data";
import type { ArchivoRepositorio, CarpetaRepositorio, ContenidoRepositorio, VersionRepositorio } from "@/domain/entities/Repositorio";

const BUCKET = "repositorio";
const ROLES = ["admin", "asociado_senior", "abogado"] as const;
const MAX_BYTES = 50 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

type FolderRow = { id: string; parent_id: string | null; nombre: string; created_at: string };
type FileRow = { id: string; folder_id: string; nombre: string; creado_por: string; created_at: string };
type VersionRow = { id: string; file_id: string; storage_path: string; mime_type: string; extension: string; tamano_bytes: number; subido_por: string; created_at: string };

export async function obtenerContenidoRepositorio(carpetaId: string | null): Promise<ContenidoRepositorio> {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const foldersQuery = db.from("repository_folders").select("id,parent_id,nombre,created_at").eq("firm_id", ctx.firmId).order("nombre");
  const foldersResult = carpetaId ? foldersQuery.eq("parent_id", carpetaId) : foldersQuery.is("parent_id", null);
  const filesResult = carpetaId
    ? await db.from("repository_files").select("id,folder_id,nombre,creado_por,created_at").eq("firm_id", ctx.firmId).eq("folder_id", carpetaId).order("nombre")
    : { data: [], error: null };
  const [folders, files] = await Promise.all([foldersResult, filesResult]);
  check(folders.error); check(files.error);
  const fileRows = (files.data ?? []) as FileRow[];
  const versionResult = fileRows.length
    ? await db.from("repository_file_versions").select("id,file_id,storage_path,mime_type,extension,tamano_bytes,subido_por,created_at").eq("firm_id", ctx.firmId).in("file_id", fileRows.map((f) => f.id)).order("created_at", { ascending: true })
    : { data: [], error: null };
  check(versionResult.error);
  const versionRows = (versionResult.data ?? []) as VersionRow[];
  const names = await profiles(db, [...fileRows.map((f) => f.creado_por), ...versionRows.map((v) => v.subido_por)]);
  const versionsByFile = new Map<string, VersionRepositorio[]>();
  for (const version of versionRows) {
    const versions = versionsByFile.get(version.file_id) ?? [];
    versions.push({ id: version.id, numero: versions.length + 1, subidoPor: fullName(names.get(version.subido_por)), fechaSubida: version.created_at, tamanoBytes: version.tamano_bytes, mimeType: version.mime_type });
    versionsByFile.set(version.file_id, versions);
  }
  return {
    carpetas: ((folders.data ?? []) as FolderRow[]).map((folder) => ({ id: folder.id, parentId: folder.parent_id, nombre: folder.nombre, createdAt: folder.created_at })),
    archivos: fileRows.map((file) => ({ id: file.id, carpetaId: file.folder_id, nombre: file.nombre, creadoPor: fullName(names.get(file.creado_por)), fechaSubida: file.created_at, puedeAdministrar: ctx.role === "admin" || file.creado_por === ctx.userId || versionRows.some((version) => version.file_id === file.id && version.subido_por === ctx.userId), versiones: versionsByFile.get(file.id) ?? [] })),
  };
}

export async function obtenerRutaCarpeta(carpetaId: string): Promise<CarpetaRepositorio[]> {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const route: CarpetaRepositorio[] = [];
  let id: string | null = carpetaId;
  while (id) {
    const result = await db.from("repository_folders").select("id,parent_id,nombre,created_at").eq("firm_id", ctx.firmId).eq("id", id).single();
    check(result.error);
    const folder = result.data as FolderRow;
    route.unshift({ id: folder.id, parentId: folder.parent_id, nombre: folder.nombre, createdAt: folder.created_at });
    id = folder.parent_id;
  }
  return route;
}

export async function crearCarpeta(nombre: string, parentId: string | null) {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const result = await db.from("repository_folders").insert({ firm_id: ctx.firmId, parent_id: parentId, nombre: nombre.trim(), creado_por: ctx.userId }).select("id,parent_id,nombre,created_at").single();
  check(result.error);
  const row = result.data as FolderRow;
  return { id: row.id, parentId: row.parent_id, nombre: row.nombre, createdAt: row.created_at } satisfies CarpetaRepositorio;
}

export async function renombrarCarpeta(id: string, nombre: string) {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const result = await db.from("repository_folders").update({ nombre: nombre.trim() }).eq("firm_id", ctx.firmId).eq("id", id).select("id");
  check(result.error);
  if (!result.data?.length) throw new Error("No se encontró la carpeta.");
}

export async function eliminarCarpeta(id: string) {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const result = await db.from("repository_folders").delete().eq("firm_id", ctx.firmId).eq("id", id).select("id");
  check(result.error);
  if (!result.data?.length) throw new Error("La carpeta debe estar vacía para eliminarla.");
}

export async function subirArchivo(carpetaId: string, file: File): Promise<void> {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  if (!file.size || file.size > MAX_BYTES) throw new Error("El archivo debe pesar entre 1 byte y 50 MB.");
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimeType = ALLOWED_TYPES[extension];
  if (!mimeType) throw new Error("Solo se permiten archivos Word, Excel y PDF.");
  const folder = await db.from("repository_folders").select("id").eq("firm_id", ctx.firmId).eq("id", carpetaId).single();
  check(folder.error);
  const prior = await db.from("repository_files").select("id,creado_por,created_at").eq("firm_id", ctx.firmId).eq("folder_id", carpetaId).eq("nombre", file.name).limit(1);
  check(prior.error);
  const existing = (prior.data?.[0] ?? null) as Pick<FileRow, "id" | "creado_por" | "created_at"> | null;
  const fileId = existing?.id ?? crypto.randomUUID();
  if (!existing) {
    const created = await db.from("repository_files").insert({ id: fileId, firm_id: ctx.firmId, folder_id: carpetaId, nombre: file.name, creado_por: ctx.userId });
    check(created.error);
  }
  const versionId = crypto.randomUUID();
  const path = `${ctx.firmId}/${fileId}/${versionId}.${extension}`;
  const saved = await db.from("repository_file_versions").insert({ id: versionId, firm_id: ctx.firmId, file_id: fileId, storage_path: path, mime_type: mimeType, extension, tamano_bytes: file.size, subido_por: ctx.userId });
  if (saved.error) {
    if (!existing) {
      const cleanup = await db.from("repository_files").delete().eq("firm_id", ctx.firmId).eq("id", fileId);
      check(cleanup.error);
    }
    throw new Error(saved.error.message);
  }
  const uploaded = await db.storage.from(BUCKET).upload(path, file, { upsert: false, contentType: mimeType });
  if (uploaded.error) {
    const removeObject = await db.storage.from(BUCKET).remove([path]);
    check(removeObject.error);
    const removeVersion = await db.from("repository_file_versions").delete().eq("firm_id", ctx.firmId).eq("id", versionId);
    check(removeVersion.error);
    if (!existing) {
      const removeFile = await db.from("repository_files").delete().eq("firm_id", ctx.firmId).eq("id", fileId);
      check(removeFile.error);
    }
    throw new Error(uploaded.error.message);
  }
}

export async function obtenerDescargaVersion(versionId: string): Promise<string> {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const version = await db.from("repository_file_versions").select("storage_path").eq("firm_id", ctx.firmId).eq("id", versionId).single();
  check(version.error);
  if (!version.data) throw new Error("No se encontró esta versión del archivo.");
  const signed = await db.storage.from(BUCKET).createSignedUrl(version.data.storage_path, 300, { download: true });
  check(signed.error);
  if (!signed.data) throw new Error("No se pudo generar el enlace de descarga.");
  return signed.data.signedUrl;
}

export async function renombrarArchivo(id: string, nombre: string) {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const result = await db.from("repository_files").update({ nombre: nombre.trim() }).eq("firm_id", ctx.firmId).eq("id", id).select("id");
  check(result.error);
  if (!result.data?.length) throw new Error("Solo quien subió una versión o el administrador puede renombrar este archivo.");
}

export async function eliminarArchivo(id: string) {
  const { db, ctx } = await browserContext();
  requireRole(ctx, ROLES);
  const versions = await db.from("repository_file_versions").select("storage_path").eq("firm_id", ctx.firmId).eq("file_id", id);
  check(versions.error);
  if (versions.data?.length) {
    const removed = await db.storage.from(BUCKET).remove(versions.data.map((version) => version.storage_path));
    check(removed.error);
  }
  const result = await db.from("repository_files").delete().eq("firm_id", ctx.firmId).eq("id", id).select("id");
  check(result.error);
  if (!result.data?.length) throw new Error("Solo quien subió una versión o el administrador puede eliminar este archivo.");
}
