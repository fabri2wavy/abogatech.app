from pathlib import Path
root=Path(__file__).resolve().parents[2]
def edit(path, pairs):
    p=root/path
    text=p.read_text(encoding='utf-8')
    for a,b in pairs:
        if a not in text:
            if b in text: continue
            raise ValueError(f'Fragmento ausente en {path}: {a[:70]}')
        text=text.replace(a,b)
    p.write_text(text,encoding='utf-8')
edit('app/reset-password/page.tsx', [
    ('password.length < 8','password.length < 12'),('al menos 8 caracteres','al menos 12 caracteres'),('minLength={8}','minLength={12}'),('<form onSubmit={submit}', '<form noValidate onSubmit={submit}')])
edit('app/dashboard/perfil/page.tsx', [
    ('passwordData.nueva.length < 6','passwordData.nueva.length < 12 || passwordData.nueva.length > 128'),
    ('La contraseña debe tener al menos 6 caracteres.','La contraseña debe tener entre 12 y 128 caracteres.'),
    ('<form onSubmit={handleCambiarContrasena}', '<form noValidate onSubmit={handleCambiarContrasena}')])
edit('supabase/config.toml', [('minimum_password_length = 6','minimum_password_length = 12'),
    ('[auth.mfa.totp]\nenroll_enabled = false\nverify_enabled = false','[auth.mfa.totp]\nenroll_enabled = true\nverify_enabled = true')])
(root/'app/dashboard/reportes/page.tsx').write_text('''import ReportesPeriodo from '@/components/reportes/ReportesPeriodo';
import { todayBO } from '@/infrastructure/backend/finance';

export default function ReportesPage() {
  const hoy = todayBO();
  return <div className="space-y-4">
    <div className="px-6 pt-6">
      <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Reportes</h1>
      <p className="text-sm text-[var(--color-text-muted)]">Consulta y exporta la actividad de tu firma por período.</p>
    </div>
    <ReportesPeriodo filtroInicial={{ desde: `${hoy.slice(0, 7)}-01`, hasta: hoy, moneda: 'BOB' }} />
  </div>;
}
''',encoding='utf-8')
