"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus, CheckCircle2, Users, Plus, User, Building2, AlertTriangle, X } from "lucide-react";
import { Cliente } from "@/domain/entities/Cliente";
import { obtenerPaginaClientes } from "@/infrastructure/repositories/clienteRepository";
import { obtenerPerfilActual } from "@/infrastructure/repositories/usuarioRepository";
import { CLIENTES_POR_PAGINA } from "@/domain/validation/paginacion";
import { crearClienteAction } from "@/infrastructure/actions/clienteActions";
import { Button } from "@/components/ui/Button";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { ClienteForm, ClienteFormValues } from "@/components/clientes/ClienteForm";
import css from "./page.module.css";

/* ══════════════════════════════════════════════════════════════
   PÁGINA PRINCIPAL: Clientes
   ══════════════════════════════════════════════════════════════ */
export default function ClientesPage() {
  const router = useRouter();
  const [autorizado, setAutorizado] = useState(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cargando, setCargando] = useState(true);

  /* ── Modal state ────────────────────────────────────────────── */
  const [mostrarModal, setMostrarModal] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [pagina, setPagina] = useState(1);
  const [total, setTotal] = useState(0);
  const [revision, setRevision] = useState(0);

  /* ── Carga inicial ──────────────────────────────────────────── */
  useEffect(() => {
    let cancelado = false;
    async function verificarAcceso() {
      const perfil = await obtenerPerfilActual();
      if (cancelado) return;
      if (!perfil || perfil.rol === "cliente") {
        router.replace("/dashboard");
        return;
      }
      setAutorizado(true);
    }
    void verificarAcceso();
    return () => { cancelado = true; };
  }, [router]);

  useEffect(() => {
    if (!autorizado) return;
    let cancelado = false;
    async function cargar() {
      setCargando(true);
      setLoadError('');
      try {
        const data = await obtenerPaginaClientes(pagina, searchTerm);
        if (cancelado) return;
        const ultima = Math.max(1, Math.ceil(data.total / CLIENTES_POR_PAGINA));
        if (pagina > ultima) { setPagina(ultima); return; }
        setClientes(data.clientes);
        setTotal(data.total);
      } catch (error) {
        if (cancelado) return;
        setClientes([]);
        setLoadError(error instanceof Error ? error.message : "No se pudieron cargar los clientes.");
      } finally {
        if (!cancelado) setCargando(false);
      }
    }
    const timer = setTimeout(() => { void cargar(); }, 250);
    return () => { cancelado = true; clearTimeout(timer); };
  }, [autorizado, pagina, searchTerm, revision]);
  const clientesFiltrados = clientes;
  const paginas = Math.max(1, Math.ceil(total / CLIENTES_POR_PAGINA));

  /* ── Helpers ────────────────────────────────────────────────── */
  const cerrarModal = useCallback(() => {
    setFormError("");
    setMostrarModal(false);
  }, []);

  const modalRef = useModalDialog(mostrarModal, cerrarModal, { disabled: guardando, lockScroll: true });

  /* ── Enviar al Backend ──────────────────────────────────────── */
  const handleGuardar = async (valores: ClienteFormValues) => {
    setGuardando(true);
    setFormError("");

    try {
      const resultado = await crearClienteAction(valores);

      if (resultado.success && resultado.data) {
        setPagina(1);
        setRevision((actual) => actual + 1);
        setSuccessMessage("El cliente se creó correctamente.");
        cerrarModal();
      } else {
        setFormError(resultado.error || "Error desconocido al registrar el cliente.");
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Ocurrió un error inesperado.");
    } finally {
      setGuardando(false);
    }
  };

  if (!autorizado) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[var(--color-brand)]" />
        <p className="mt-3 text-sm text-[var(--color-text-muted)]">Verificando permisos…</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-in fade-in duration-500">

      {/* ── Cabecera ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 mb-2">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Directorio de Clientes</h1>
          <p className="mt-1 text-sm text-gray-500">Gestión de personas registradas en la firma.</p>
        </div>
        <Button variant="primary" onClick={() => setMostrarModal(true)}>
          <Plus className="w-5 h-5 mr-2" />
          Nuevo Cliente
        </Button>
      </div>

      {successMessage && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex justify-between gap-3">
          <span>{successMessage}</span>
          <button type="button" onClick={() => setSuccessMessage("")} aria-label="Cerrar confirmación">×</button>
        </div>
      )}
      {loadError && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{loadError}</div>}

      {/* ── Barra de Búsqueda ─────────────────────────────────── */}
      <div className="bg-white p-4 border border-gray-200 rounded-xl shadow-sm">
        <div className="relative">
          <input
            type="text"
            placeholder="Buscar por nombre, correo o teléfono..."
            aria-label="Buscar clientes por nombre, correo o teléfono"
            maxLength={120}
            className="w-full pl-11 pr-4 py-2.5 text-sm rounded-lg border border-gray-200 bg-gray-50/50 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 outline-none transition-all placeholder:text-gray-400"
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPagina(1); setCargando(true); }}
          />
        </div>
      </div>

      {/* ── Listado móvil (tarjetas < 640px) + Tabla escritorio ─── */}
      <div className="sm:hidden space-y-3">
        {cargando && (
          <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
            Cargando clientes…
          </div>
        )}
        {!cargando && !loadError && clientesFiltrados.length === 0 && (
          <div className="bg-white border border-gray-200 rounded-xl p-6 text-center text-sm text-gray-500">
            {searchTerm ? "No hay clientes que coincidan con la búsqueda." : "Aún no hay clientes en esta firma."}
          </div>
        )}
        {!cargando && clientesFiltrados.map((c) => (
          <div key={c.id} className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`p-2 rounded-md border shrink-0 ${c.tipoCliente === 'empresa' ? 'bg-purple-50/50 border-purple-100' : 'bg-gray-50 border-gray-100'}`}>
                  {c.tipoCliente === 'empresa' ? <Building2 className="w-4 h-4" /> : <User className="w-4 h-4" />}
                </div>
                <span className="text-sm font-bold text-gray-900 truncate">{c.nombreCompleto}</span>
              </div>
              <span className={`${css.badge} shrink-0 ${c.etapaComercial === 'potencial' ? css.badgePotencial : css.badgeActivo}`}>
                {c.etapaComercial === 'potencial' ? 'Potencial' : 'Activo'}
              </span>
            </div>
            <div className="text-xs text-gray-500 space-y-1">
              <p className="truncate">{c.email && !c.email.includes('@temp.local') ? c.email : "Sin correo"}</p>
              <p>{c.telefono || "Sin teléfono"}</p>
            </div>
            <div className="pt-2 border-t border-gray-100 flex justify-end">
              <Link
                href={`/dashboard/clientes/${c.id}`}
                className="text-sm font-semibold text-blue-600 hover:text-blue-800"
              >
                Ver Detalles
              </Link>
            </div>
          </div>
        ))}
      </div>

      {/* ── Tabla (escritorio >= 640px) ─────────────────────────── */}
      <div className="hidden sm:block bg-white border border-gray-200 shadow-sm rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse whitespace-nowrap">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200">
                <th className="py-3 px-6 text-xs font-semibold text-gray-500 uppercase tracking-widest">Nombre Completo</th>
                <th className="py-3 px-6 text-xs font-semibold text-gray-500 uppercase tracking-widest">Correo Electrónico</th>
                <th className="py-3 px-6 text-xs font-semibold text-gray-500 uppercase tracking-widest">Teléfono</th>
                <th className="py-3 px-6 text-xs font-semibold text-gray-500 uppercase tracking-widest">Estado</th>
                <th className="py-3 px-6 text-xs font-semibold text-gray-500 uppercase tracking-widest text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cargando && <tr><td colSpan={5} className="py-10 text-center text-sm text-gray-500">Cargando clientes…</td></tr>}
              {!cargando && !loadError && clientesFiltrados.length === 0 && (
                <tr><td colSpan={5} className="py-10 text-center text-sm text-gray-500">{searchTerm ? "No hay clientes que coincidan con la búsqueda." : "Aún no hay clientes en esta firma."}</td></tr>
              )}
              {!cargando && clientesFiltrados.map((c) => (
                <tr key={c.id} className="hover:bg-gray-50 transition-colors group">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-md border ${c.tipoCliente === 'empresa' ? 'bg-purple-50/50 border-purple-100' : 'bg-gray-50 border-gray-100'}`}>
                        {c.tipoCliente === 'empresa' ? <Building2 className="w-4 h-4" /> : <User className="w-4 h-4" />}
                      </div>
                      <span className="text-sm font-bold text-gray-900">{c.nombreCompleto}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-sm text-gray-500">{c.email && !c.email.includes('@temp.local') ? c.email : "—"}</td>
                  <td className="py-4 px-6 text-sm text-gray-500">{c.telefono || "—"}</td>
                  <td className="py-4 px-6">
                    <span className={`${css.badge} ${c.etapaComercial === 'potencial' ? css.badgePotencial : css.badgeActivo}`}>
                      {c.etapaComercial === 'potencial' ? 'Potencial' : 'Activo'}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <Link
                      href={`/dashboard/clientes/${c.id}`}
                      className="text-sm font-medium text-blue-600 hover:text-blue-800"
                    >
                      Ver Detalles
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <nav aria-label="Páginas de clientes" className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-[var(--color-text-muted)]">{cargando ? 'Cargando resultados…' : `${total} clientes · Página ${pagina} de ${paginas}`}</p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={cargando || pagina === 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
          <Button variant="secondary" disabled={cargando || pagina >= paginas} onClick={() => setPagina(pagina + 1)}>Siguiente</Button>
        </div>
      </nav>
      {/* ═══════════════════════════════════════════════════════════
          MODAL: REGISTRAR NUEVO CLIENTE
         ═══════════════════════════════════════════════════════════ */}
      {mostrarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-crear-cliente-titulo"
            tabIndex={-1}
            className="relative w-full max-w-4xl bg-white rounded-xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden focus:outline-none"
          >
            <div className="px-8 py-5 flex items-center justify-between border-b border-gray-100 shrink-0">
              <h3 id="modal-crear-cliente-titulo" className="text-2xl font-bold text-gray-900 flex items-center gap-3">
                <UserPlus className="w-6 h-6 text-blue-600" />
                Registrar Nuevo Cliente
              </h3>
              <button
                type="button"
                onClick={cerrarModal}
                disabled={guardando}
                aria-label="Cerrar modal"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-900 hover:bg-gray-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 flex flex-col overflow-hidden min-h-0">
              <div className="px-8 py-6 overflow-y-auto flex-1" style={{ maxHeight: 'calc(90vh - 80px)' }}>
                {formError && (
                  <div role="alert" className="p-4 mb-6 rounded-xl bg-red-50 border border-red-200 flex gap-3 text-red-800 text-base font-medium">
                    <AlertTriangle className="w-6 h-6 flex-shrink-0" />
                    {formError}
                  </div>
                )}

                <ClienteForm
                  onSubmit={handleGuardar}
                  onCancel={cerrarModal}
                  isSubmitting={guardando}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
