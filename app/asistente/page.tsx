'use client';

import { useState, useEffect, useRef } from 'react';
import { createClient } from '@/infrastructure/supabase/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Brand } from '@/components/ui/Brand';
import { obtenerPerfilActual } from '@/infrastructure/repositories/usuarioRepository';

export default function AsistenteLegal() {
    const router = useRouter();
    const [mensajes, setMensajes] = useState<{ rol: string, contenido: string }[]>([]);
    const [input, setInput] = useState('');
    const [cargando, setCargando] = useState(false);
    const [estado, setEstado] = useState<'inicial' | 'enviando' | 'respondiendo' | 'recibido' | 'error'>('inicial');
    const [sesionVerificada, setSesionVerificada] = useState(false);
    const [accesoDenegado, setAccesoDenegado] = useState(false);
    const envioEnCurso = useRef(false);

    const [usuarioId, setUsuarioId] = useState<string | null>(null);
    const [archivoBase64, setArchivoBase64] = useState<string | null>(null);
    const [nombreArchivo, setNombreArchivo] = useState<string>('');

    // Validar sesión real del navegador y rol autorizado
    useEffect(() => {
        const supabase = createClient();
        let cancelado = false;

        const revisarSesion = async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (cancelado) return;
            if (user) {
                const perfil = await obtenerPerfilActual();
                if (cancelado) return;
                if (!perfil || perfil.rol === 'cliente' || perfil.rol === 'finanzas') {
                    setAccesoDenegado(true);
                    setSesionVerificada(true);
                    router.replace('/dashboard');
                    return;
                }
                setUsuarioId(user.id);
            }
            setSesionVerificada(true);
        };

        void revisarSesion();

        const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
            setUsuarioId(session?.user?.id || null);
        });

        return () => {
            cancelado = true;
            authListener.subscription.unsubscribe();
        };
    }, [router]);

    const manejarArchivo = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file && file.type === "application/pdf") {
            if (file.size > 5 * 1024 * 1024) {
                setMensajes((prev) => [...prev, { rol: 'ia', contenido: 'El PDF supera el límite de 5 MB.' }]);
                e.target.value = '';
                return;
            }
            setNombreArchivo(file.name);
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64String = (reader.result as string).split(',')[1];
                setArchivoBase64(base64String);
            };
            reader.onerror = () => setMensajes((prev) => [...prev, { rol: 'ia', contenido: 'No se pudo leer el PDF.' }]);
            reader.readAsDataURL(file);
        } else {
            alert("Por favor, sube solo archivos PDF.");
        }
    };

    const enviarMensaje = async (e: React.FormEvent) => {
        e.preventDefault();
        if ((!input.trim() && !archivoBase64) || !usuarioId || envioEnCurso.current) return;
        envioEnCurso.current = true;

        const nuevaPregunta = input;
        setMensajes((prev) => [...prev, { rol: 'usuario', contenido: nuevaPregunta }]);
        setInput('');
        setCargando(true);
        setEstado('enviando');

        try {
            const res = await fetch('/api/asistente', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pregunta: nuevaPregunta,
                    archivo: archivoBase64,
                    historial: mensajes.map(({ rol, contenido }) => ({
                        role: rol === 'usuario' ? 'user' : 'assistant',
                        content: contenido,
                    }))
                })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || 'No se pudo procesar la consulta.');
            }
            setEstado('respondiendo');
            setMensajes((prev) => [...prev, { rol: 'ia', contenido: data.respuesta }]);
            setEstado('recibido');
        } catch (error) {
            setMensajes((prev) => [...prev, { rol: 'ia', contenido: error instanceof Error ? error.message : 'Error de conexión.' }]);
            setEstado('error');
        } finally {
            envioEnCurso.current = false;
            setCargando(false);
            setArchivoBase64(null);
            setNombreArchivo('');
        }
    };

    if (!sesionVerificada) {
        return <div className="flex h-screen items-center justify-center bg-gray-50">Verificando sesión…</div>;
    }

    if (!usuarioId || accesoDenegado) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-50">
                <div className="text-center p-8 bg-white shadow-lg rounded-xl space-y-3">
                    <h2 className="text-xl font-bold text-gray-800">Acceso Restringido</h2>
                    <p className="text-gray-500">
                      {accesoDenegado
                        ? 'Tu rol no tiene acceso al asistente jurídico interno.'
                        : 'Por favor, inicia sesión en ABOGATECH para usar el asistente AI.'}
                    </p>
                    {accesoDenegado && (
                      <Link href="/dashboard" className="inline-block text-sm font-semibold text-blue-600 hover:underline">
                        Volver a mi portal
                      </Link>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col h-screen bg-gray-50 font-sans">
            <header className="bg-[var(--color-navy)] text-white p-4 sm:px-8 shadow-md flex flex-wrap gap-4 items-center justify-between">
                <div className="flex items-center gap-4"><Link href="/dashboard" aria-label="Volver al panel" className="p-2 rounded-lg hover:bg-white/10"><ArrowLeft size={20} /></Link><Brand light /><h1 className="sr-only">ABOGATECH IA</h1></div>
                <div className="flex items-center gap-2 text-sm text-green-400">
                    <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
                    Sesión iniciada
                </div>
            </header>

            <main className="flex-1 overflow-y-auto p-4 space-y-4">
                <p className="sr-only" role="status" aria-live="polite">
                    {estado === 'inicial' ? 'Listo para recibir una consulta.' : estado === 'enviando' ? 'Enviando consulta.' : estado === 'respondiendo' ? 'El asistente está preparando una respuesta.' : estado === 'recibido' ? 'Respuesta recibida.' : 'La consulta terminó con un error.'}
                </p>
                {mensajes.length === 0 && (
                    <div className="text-center text-gray-400 mt-20">
                        <p className="text-lg">Asistente Privado y Lector de Documentos.</p>
                        <p className="text-sm">Escribe tu consulta o adjunta un expediente PDF.</p>
                    </div>
                )}

                {mensajes.map((msg, index) => (
                    <div key={index} className={`flex ${msg.rol === 'usuario' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[75%] p-3 rounded-lg shadow-sm whitespace-pre-wrap break-words ${msg.rol === 'usuario' ? 'bg-blue-600 text-white rounded-br-none' : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none'}`}>
                            {msg.contenido}
                        </div>
                    </div>
                ))}

                {cargando && (
                    <div className="flex justify-start">
                        <div className="bg-white text-gray-500 border p-3 rounded-lg rounded-bl-none shadow-sm animate-pulse">
                            Analizando...
                        </div>
                    </div>
                )}
            </main>

            <footer className="p-4 bg-white border-t border-gray-200 shadow-inner flex flex-col gap-2">
                {nombreArchivo && (
                    <div className="text-sm text-green-600 font-medium bg-green-50 p-2 rounded-md border border-green-200 inline-block">
                        📄 Documento cargado: {nombreArchivo}
                    </div>
                )}
                <form noValidate onSubmit={enviarMensaje} className="flex gap-2">
                    <label className="cursor-pointer bg-slate-200 hover:bg-slate-300 text-slate-700 p-3 rounded-lg flex items-center justify-center transition-colors">
                        <input type="file" accept=".pdf" aria-label="Adjuntar archivo PDF" className="hidden" onChange={manejarArchivo} />
                        📎 PDF
                    </label>

                    <input
                        type="text"
                        aria-label="Consulta legal"
                        maxLength={8000}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Escribe tu consulta legal..."
                        className="flex-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-black"
                        disabled={cargando}
                    />
                    <button
                        type="submit"
                        disabled={cargando}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium transition-colors"
                    >
                        Enviar
                    </button>
                </form>
            </footer>
        </div>
    );
}
