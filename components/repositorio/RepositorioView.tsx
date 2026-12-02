"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowDownToLine, ChevronRight, FileSpreadsheet, FileText, Folder, FolderPlus, MoreHorizontal, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import type { ArchivoRepositorio, CarpetaRepositorio, ContenidoRepositorio } from "@/domain/entities/Repositorio";
import { crearCarpeta, eliminarArchivo, eliminarCarpeta, obtenerContenidoRepositorio, obtenerDescargaVersion, obtenerRutaCarpeta, renombrarArchivo, renombrarCarpeta, subirArchivo } from "@/infrastructure/repositories/repositorioRepository";
import styles from "./RepositorioView.module.css";

const emptyContent: ContenidoRepositorio = { carpetas: [], archivos: [] };
const acceptedFiles = ".doc,.docx,.xls,.xlsx,.pdf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-BO", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatSize(value: number) {
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function FileIcon({ name }: { name: string }) {
  const extension = name.split(".").pop()?.toLowerCase();
  const Icon = extension === "xls" || extension === "xlsx" ? FileSpreadsheet : FileText;
  return <span className={styles.fileIcon}><Icon size={19} aria-hidden="true" /></span>;
}

function FolderRow({ folder, onOpen, onRename, onDelete }: { folder: CarpetaRepositorio; onOpen: () => void; onRename: () => void; onDelete: () => void }) {
  return <div className={styles.itemRow}>
    <button className={styles.itemMain} onClick={onOpen} title={`Abrir ${folder.nombre}`}><span className={styles.folderIcon}><Folder size={19} /></span><span className={styles.itemText}><strong>{folder.nombre}</strong><small>Carpeta</small></span></button>
    <div className={styles.itemActions}><button onClick={onRename} aria-label={`Renombrar ${folder.nombre}`} title="Renombrar carpeta"><Pencil size={16} /></button><button className={styles.dangerAction} onClick={onDelete} aria-label={`Eliminar ${folder.nombre}`} title="Eliminar carpeta vacía"><Trash2 size={16} /></button></div>
  </div>;
}

function FileRow({ file, onRename, onDelete, onDownload }: { file: ArchivoRepositorio; onRename: () => void; onDelete: () => void; onDownload: (versionId: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const latest = file.versiones[file.versiones.length - 1];
  return <div className={styles.fileBlock}>
    <div className={styles.itemRow}>
      <button className={styles.itemMain} onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} title="Ver versiones del archivo"><FileIcon name={file.nombre} /><span className={styles.itemText}><strong>{file.nombre}</strong><small>{latest ? `${latest.subidoPor} · ${formatDate(latest.fechaSubida)}` : "Sin versiones"}</small></span><span className={styles.versionBadge}>v{file.versiones.length}</span></button>
      <div className={styles.itemActions}>{latest && <button onClick={() => onDownload(latest.id)} aria-label={`Descargar ${file.nombre}`} title="Descargar última versión"><ArrowDownToLine size={17} /></button>}{file.puedeAdministrar && <><button onClick={onRename} aria-label={`Renombrar ${file.nombre}`} title="Renombrar archivo"><Pencil size={16} /></button><button className={styles.dangerAction} onClick={onDelete} aria-label={`Eliminar ${file.nombre}`} title="Eliminar archivo"><Trash2 size={16} /></button></>}</div>
    </div>
    {expanded && <div className={styles.versions}>{file.versiones.slice().reverse().map((version) => <div className={styles.versionRow} key={version.id}><span><strong>Versión {version.numero}</strong><small>{version.subidoPor} · {formatDate(version.fechaSubida)} · {formatSize(version.tamanoBytes)}</small></span><button onClick={() => onDownload(version.id)} aria-label={`Descargar versión ${version.numero}`}><ArrowDownToLine size={16} /> Descargar</button></div>)}</div>}
  </div>;
}

export default function RepositorioView() {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [route, setRoute] = useState<CarpetaRepositorio[]>([]);
  const [content, setContent] = useState<ContenidoRepositorio>(emptyContent);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [items, breadcrumbs] = await Promise.all([obtenerContenidoRepositorio(folderId), folderId ? obtenerRutaCarpeta(folderId) : Promise.resolve([])]);
      setContent(items); setRoute(breadcrumbs);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el repositorio.");
    } finally { setLoading(false); }
  }, [folderId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function perform(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError("");
    try { await action(); await refresh(); setError(success); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo completar la operación."); }
    finally { setBusy(false); }
  }

  async function newFolder() {
    const name = window.prompt("Nombre de la carpeta");
    if (name?.trim()) await perform(() => crearCarpeta(name, folderId), "Carpeta creada.");
  }

  async function renameFolder(folder: CarpetaRepositorio) {
    const name = window.prompt("Nuevo nombre de la carpeta", folder.nombre);
    if (name?.trim() && name.trim() !== folder.nombre) await perform(() => renombrarCarpeta(folder.id, name), "Carpeta renombrada.");
  }

  async function removeFolder(folder: CarpetaRepositorio) {
    if (window.confirm(`¿Eliminar la carpeta “${folder.nombre}”? Solo puede eliminarse cuando esté vacía.`)) await perform(() => eliminarCarpeta(folder.id), "Carpeta eliminada.");
  }

  async function uploadFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!folderId || !selected.length) return;
    setBusy(true); setError("");
    try {
      for (const file of selected) await subirArchivo(folderId, file);
      setError(selected.length === 1 ? "Archivo subido. Si el nombre ya existía en esta carpeta, se guardó como una nueva versión." : `${selected.length} archivos subidos.`);
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo subir el archivo."); await refresh(); }
    finally { setBusy(false); }
  }

  async function renameFile(file: ArchivoRepositorio) {
    const name = window.prompt("Nuevo nombre del archivo", file.nombre);
    if (name?.trim() && name.trim() !== file.nombre) await perform(() => renombrarArchivo(file.id, name), "Archivo renombrado.");
  }

  async function removeFile(file: ArchivoRepositorio) {
    if (window.confirm(`¿Eliminar “${file.nombre}” y todas sus ${file.versiones.length} versiones?`)) await perform(() => eliminarArchivo(file.id), "Archivo eliminado.");
  }

  async function downloadVersion(versionId: string) {
    try { window.location.assign(await obtenerDescargaVersion(versionId)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo descargar el archivo."); }
  }

  return <section className={styles.page}>
    <header className={styles.header}><div><p className={styles.eyebrow}>DOCUMENTOS COMPARTIDOS</p><h1>Repositorio</h1><p>Modelos, escritos y archivos generales del estudio.</p></div><div className={styles.headerActions}><button type="button" className={styles.secondaryButton} onClick={newFolder} disabled={busy}><FolderPlus size={17} /> Nueva carpeta</button><button type="button" className={styles.primaryButton} onClick={() => inputRef.current?.click()} disabled={!folderId || busy} title={!folderId ? "Abre una carpeta para subir archivos" : "Subir archivos"}><Upload size={17} /> Subir archivos</button><input ref={inputRef} aria-label="Seleccionar archivos para subir" className={styles.hiddenInput} type="file" accept={acceptedFiles} multiple onChange={uploadFiles} /></div></header>

    <nav className={styles.breadcrumbs} aria-label="Ruta de carpetas"><button type="button" onClick={() => setFolderId(null)}>Repositorio</button>{route.map((folder) => <span className={styles.crumb} key={folder.id}><ChevronRight size={14} /><button type="button" onClick={() => setFolderId(folder.id)}>{folder.nombre}</button></span>)}</nav>

    {error && <div className={error.includes("No se pudo") || error.includes("Solo ") || error.includes("debe") ? styles.error : styles.notice} role={error.includes("No se pudo") || error.includes("Solo ") || error.includes("debe") ? "alert" : "status"}><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Cerrar mensaje"><X size={15} /></button></div>}
    <div className={styles.panel}><div className={styles.panelHeading}><div><h2>{folderId ? route.at(-1)?.nombre ?? "Carpeta" : "Carpetas principales"}</h2><span>{content.carpetas.length} carpetas · {content.archivos.length} archivos</span></div><MoreHorizontal size={19} className={styles.panelMark} /></div>
      {loading ? <div className={styles.empty}><span className={styles.loader} /> Cargando documentos…</div> : content.carpetas.length === 0 && content.archivos.length === 0 ? <div className={styles.empty}><Folder size={27} /><strong>Esta carpeta está vacía</strong><span>Crea una subcarpeta o sube Word, Excel y PDF para compartirlos con el equipo.</span>{folderId && <button className={styles.inlineButton} onClick={() => inputRef.current?.click()}><Plus size={15} /> Subir primer archivo</button>}</div> : <div className={styles.list}>{content.carpetas.map((folder) => <FolderRow key={folder.id} folder={folder} onOpen={() => setFolderId(folder.id)} onRename={() => void renameFolder(folder)} onDelete={() => void removeFolder(folder)} />)}{content.archivos.map((file) => <FileRow key={file.id} file={file} onRename={() => void renameFile(file)} onDelete={() => void removeFile(file)} onDownload={(versionId) => void downloadVersion(versionId)} />)}</div>}
      <footer className={styles.panelFooter}>Los archivos pueden tener hasta 50 MB. Cada nueva carga con el mismo nombre en esta carpeta crea una versión.</footer>
    </div>
  </section>;
}
