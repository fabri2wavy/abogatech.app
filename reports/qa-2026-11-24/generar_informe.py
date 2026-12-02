from pathlib import Path
from collections import Counter
from xml.sax.saxutils import escape
import json
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.pagesizes import A4
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output/pdf/ABOGATECH-Cumplimiento-QA-2026-11-24.pdf'
OUT.parent.mkdir(parents=True, exist_ok=True)
pdfmetrics.registerFont(TTFont('Arial', 'C:/Windows/Fonts/arial.ttf'))
pdfmetrics.registerFont(TTFont('Arial-Bold', 'C:/Windows/Fonts/arialbd.ttf'))
pdfmetrics.registerFontFamily('Arial', normal='Arial', bold='Arial-Bold', italic='Arial', boldItalic='Arial-Bold')
styles = getSampleStyleSheet()
for name in ['Normal', 'Title', 'Heading1', 'Heading2']:
    styles[name].fontName = 'Arial-Bold' if name != 'Normal' else 'Arial'
    styles[name].textColor = colors.black
styles['Normal'].fontSize = 10
styles['Normal'].leading = 14
styles['Normal'].spaceAfter = 8
styles['Title'].fontSize = 25
styles['Title'].leading = 29
styles['Title'].alignment = TA_LEFT
styles['Title'].spaceAfter = 17
styles['Heading1'].fontSize = 17
styles['Heading1'].leading = 21
styles['Heading1'].spaceAfter = 12
styles['Heading2'].fontSize = 11
styles['Heading2'].leading = 15
styles['Heading2'].spaceBefore = 9
styles['Heading2'].spaceAfter = 6
styles.add(ParagraphStyle('Cell', fontName='Arial', fontSize=9, leading=12, spaceAfter=0))
styles.add(ParagraphStyle('Small', fontName='Arial', fontSize=8, leading=11, textColor=colors.HexColor('#475569'), spaceAfter=6))
styles.add(ParagraphStyle('TH', fontName='Arial-Bold', fontSize=9, leading=12, textColor=colors.white))
story = []
def p(t, style='Normal'):
    return Paragraph(t, styles[style])
def para(t, style='Normal'):
    story.append(p(t, style))
def title(t, note=None):
    para(t, 'Heading1')
    if note: para(note)
def newpage(): story.append(PageBreak())
def table(rows, widths, header=True):
    t = Table(rows, colWidths=widths, repeatRows=1 if header else 0, hAlign='LEFT')
    cmds = [('VALIGN',(0,0),(-1,-1),'TOP'),('GRID',(0,0),(-1,-1),0.4,colors.HexColor('#D9D9D9')),('LEFTPADDING',(0,0),(-1,-1),9),('RIGHTPADDING',(0,0),(-1,-1),9),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8)]
    if header:
        cmds += [('BACKGROUND',(0,0),(-1,0),colors.HexColor('#17334C'))]
        for i in range(1,len(rows)):
            if i%2==0: cmds.append(('BACKGROUND',(0,i),(-1,i),colors.HexColor('#F3F6F8')))
    t.setStyle(TableStyle(cmds)); story.append(t); story.append(Spacer(1,10))
def matrix(items):
    rows = [[p('ID','TH'),p('Estado','TH'),p('Resultado y evidencia','TH')]]
    for ident,state,heading,body,source in items:
        text = '<b>'+escape(heading)+'</b><br/>'+escape(body)
        text += '<br/><font size="7.5" color="#475569">Evidencia: '+escape(source)+'</font>'
        rows.append([p(ident,'Cell'),p(state,'Cell'),p(text,'Cell')])
    table(rows,[42,74,391])

F = [
('F01','Parcial','Creación de expedientes', 'Existe app_save_case y pasa la prueba SQL local. La interfaz muestra errores al fallar el registro. El cierre del 404 PGRST202 exige confirmar esa función y su firma en el servidor desplegado y crear un expediente desde la aplicación.', 'supabase/migrations/202610090001_frontend_adapters.sql:3; app/dashboard/casos/page.tsx:130; tests/database.test.mjs.'),
('F02','Parcial','Asistente de IA', 'Hay integración con Groq, controles de sesión y rol, extracción real de PDF y manejo de errores. Las pruebas actuales usan un proveedor simulado; el reporte previo acredita una consulta aislada exitosa. Falta comprobar el flujo autenticado y la configuración vigente del despliegue.', 'app/api/asistente/route.ts:29; infrastructure/services/asistente.ts; tests/day2-regression.test.ts; reports/day2/provider.json.'),
('F03','Cumplido local','Alta de cliente potencial', 'El esquema admite persona potencial sin correo ni datos exclusivos del cliente activo. El alta usa una acción de servidor y devuelve el error a la pantalla. Se verifican las combinaciones persona/empresa y potencial/activo con persistencia en SQL local.', 'domain/validation/cliente.ts; infrastructure/actions/clienteActions.ts:22; app/dashboard/clientes/page.tsx:62; tests/day2-database.test.ts.'),
('F04','Parcial','Carga de datos financieros', 'El convenio puede crearse sin registrar antes un gasto inicial; la prueba SQL crea cuotas pendientes. Depende del RPC desplegado y de la creación real del expediente. Persisten problemas locales de anulación e imputaciones; el circuito financiero completo no está cerrado.', 'app/dashboard/casos/[id]/FinanzasTab.tsx; supabase/migrations/202610090001_frontend_adapters.sql:85; tests/day2-database.test.ts.'),
('F05','Cumplido local','Dirección de domicilio visible', 'El detalle carga y permite editar direccion, diferenciándola de direccionOficina. El mapeo y la recuperación de campos se ejercitan en las pruebas locales de clientes.', 'app/dashboard/clientes/[id]/page.tsx:137,378,390; infrastructure/backend/mappers.ts; tests/day2-database.test.ts.'),
('F06','Parcial','Validación de teléfono y C I', 'El teléfono rechaza letras y exige al menos siete dígitos. La identificación exige de 4 a 32 caracteres permitidos, por lo que ABC se rechaza; sin embargo, ABCD sigue siendo válido. No se acredita una validación específica de C.I. boliviana.', 'domain/validation/cliente.ts:3-17; tests/cliente-validation.test.ts. La aceptación de ABCD se comprobó en esta revisión.'),
('F07','Parcial','Detalle completo y etapa comercial', 'Se recuperan y editan nacimiento, nacionalidad, estado civil, profesión, datos de contacto y etapa potencial/activo/inactivo. El campo área no forma parte del esquema de entrada actual. El punto original no se cumple íntegramente.', 'app/dashboard/clientes/[id]/page.tsx:323-390; domain/validation/cliente.ts; tests/cliente-validation.test.ts.'),
('F08','Cumplido local','Eliminar y completar eventos', 'El modal ofrece estados completado y cancelado, y eliminación para administrador o creador. El calendario ejecuta el borrado y actualiza los datos. Las pruebas SQL locales confirman estados y permisos; el defecto de aislamiento se informa aparte.', 'components/agenda/ModalEvento.tsx:384,430; components/agenda/CalendarioInteractivo.tsx:381; tests/day2-database.test.ts.'),
('F09','Cumplido local','Error de fechas dentro del modal', 'La validación rechaza fechas iguales, inválidas o con fin anterior al inicio. El mensaje se muestra dentro del modal mediante role="alert" y también se conserva ante errores al guardar.', 'domain/validation/agenda.ts; components/agenda/ModalEvento.tsx:253,314; tests/agenda-validation.test.ts; tests/day2-regression.test.ts.'),
('F10','Pendiente','Auditoría de Agenda', 'El esquema exportado no contiene triggers de usuario para agenda_events. La prueba actual vuelve a confirmar esa ausencia. Para cerrar se necesita el registro verificable de alta, cambio y eliminación con actor y firma en el backend vigente.', 'tests/day2-database.test.ts, prueba «Backend pendiente: exportación carece de trigger de auditoría de Agenda»; reports/day2b/INFORME.md.'),
('F11','Cumplido local','Confirmación al crear y revalidación', 'Al guardar un cliente se muestra «El cliente se creó correctamente». El formulario valida en cada cambio, de modo que los errores se recalculan al corregir el campo. Confirmación sustentada en el código; falta aceptación visual en navegador.', 'app/dashboard/clientes/page.tsx:69-72; components/clientes/ClienteForm.tsx:65-68.'),
('F12','Pendiente','Cierre de modales con Escape', 'El modal de expedientes indica expresamente que Escape está deshabilitado; en el de Equipo no se encontró un controlador de Escape. El menú lateral sí lo maneja, pero eso no resuelve el hallazgo de los modales.', 'components/casos/ModalCrearExpediente.tsx:33; app/dashboard/equipo/page.tsx; app/dashboard/DashboardClientLayout.tsx:56.'),
('F13','Pendiente','Conteo de materias', 'Configuración lista los valores de firm_settings. Expedientes añade un catálogo MATERIAS_BASE independiente. Esta separación mantiene la discrepancia entre el contador de configuración y las opciones del formulario.', 'infrastructure/repositories/configuracionRepository.ts:25; app/dashboard/configuracion/page.tsx; components/casos/ExpedienteForm.tsx:128-131.'),
]
S = [
('S01','Cumplido local','Cabeceras iniciales de protección', 'Se configuran nosniff, Referrer-Policy, X-Frame-Options DENY y CSP Report-Only, conforme al arranque sugerido. Report-Only no bloquea scripts y la política permite unsafe-inline. Deben verificarse las cabeceras HTTP publicadas.', 'next.config.ts:10-38.'),
('S02','Pendiente','Cookie de sesión legible por JavaScript', 'La configuración mantiene la cookie sin HttpOnly deliberadamente. SameSite=Lax y Secure en producción son mejoras, pero la CSP actual tampoco es una política estricta de bloqueo; la exposición indicada no queda resuelta.', 'infrastructure/supabase/cookie-options.ts:3-9; next.config.ts:15,32.'),
('S03','Parcial','Invitación y política de contraseñas', 'El administrador invita por correo con inviteUserByEmail. No se cumple el mínimo recomendado de 12 caracteres: recuperación acepta 8 y la configuración local de Auth conserva 6. La aceptación no exige establecer una contraseña nueva antes de abrir el panel.', 'infrastructure/actions/equipoActions.ts:42; infrastructure/actions/recoveryActions.ts:8; supabase/config.toml:181; app/accept-invitation/AcceptInvitation.tsx.'),
('S04','Parcial','Recuperación de contraseña y MFA', 'Existen /forgot-password, /reset-password y el enlace desde login. Falta validar entrega y retorno del correo en el entorno publicado. No se encontró un flujo de alta/verificación MFA TOTP en la aplicación.', 'app/login/page.tsx; app/forgot-password/page.tsx; app/reset-password/page.tsx; infrastructure/repositories/authRepository.ts.'),
('S05','Parcial','Escrituras por firma y permisos', 'Clientes, Equipo y Finanzas usan acciones de servidor con controles de rol. Persisten operaciones desde navegador. Las pruebas rechazan cambios de firma en Clientes, pero reproducen traslado de un evento a otra firma. Falta validar roles e inmutabilidad de auditoría en el servidor real.', 'infrastructure/actions/clienteActions.ts; infrastructure/backend/data.ts; infrastructure/repositories/agendaRepository.ts; tests/day2-database.test.ts.'),
('S06','Sin verificar','CORS abierto en login', 'No se encontró Access-Control-Allow-Origin: * en la configuración ni en el código revisado. Esto no demuestra que el alojamiento o un proxy no lo añadan. Se cierra con inspección HTTP de /login en el dominio publicado.', 'next.config.ts; middleware.ts; búsqueda en app, components e infrastructure.'),
('S07','Parcial','Longitud de textos y validación de servidor', 'Hay validación de servidor en Clientes y límites específicos en IA, correo de invitación, teléfono e identificación. Nombres, dirección y otros textos de Clientes siguen sin límite general; el formulario carece de maxLength para esos campos.', 'domain/validation/cliente.ts; infrastructure/actions/clienteActions.ts; app/api/asistente/route.ts:8; components/clientes/ClienteForm.tsx.'),
('S08','Parcial','Portal de clientes y restablecimiento', 'Existe un rol cliente y una vista de portal, pero el botón de restablecimiento envía al correo del registro sin comprobar en esa pantalla una cuenta vinculada. Las pruebas locales rechazan acceso a contexto interno; falta probar acceso positivo únicamente a casos propios.', 'app/dashboard/clientes/[id]/page.tsx:193,480; app/dashboard/views/ClienteDashboard.tsx; tests/day2-database.test.ts.'),
]
U = [
('U01','Pendiente','Texto Workspace', 'El breadcrumb todavía muestra Workspace, aunque el lateral ya dice «Mi espacio de trabajo».', 'app/dashboard/DashboardClientLayout.tsx:101.'),
('U02','Cumplido local','Mi perfil', 'Existe /dashboard/perfil con edición de nombres y apellidos y mensajes de resultado.', 'app/dashboard/perfil/page.tsx:250-288; components/layout/PerfilUsuario.tsx.'),
('U03','Pendiente','Fecha en español', 'La fecha se obtiene con es-BO, pero el estilo text-transform: capitalize vuelve a capitalizar cada palabra. El problema visual continúa en el estilo.', 'components/layout/DashboardWelcome.tsx:6; components/layout/DashboardWelcome.module.css, regla .date span.'),
('U04','Cumplido local','Contadores durante la carga', 'El panel de administración muestra skeletons en lugar de cifras vacías durante la carga. Esto resuelve la retroalimentación visual; no acredita una reducción de latencia.', 'app/dashboard/views/AdminDashboard.tsx, renderizado del valor con loading y skeleton.'),
('U05','Cumplido local','Estado vacío de Clientes', 'La tabla muestra un mensaje cuando la firma aún no tiene clientes y otro cuando la búsqueda no encuentra coincidencias.', 'app/dashboard/clientes/page.tsx:135.'),
('U06','Cumplido local','Campos visibles según etapa', 'Los campos obligatorios se muestran al seleccionar Activo o Potencial mediante watch y renderizado condicional, sin esperar al intento de guardar.', 'components/clientes/ClienteForm.tsx:77-98,241-299.'),
('U07','Parcial','Validaciones consistentes en español', 'Alta y edición comparten clienteInputSchema y mensajes propios. Ambos formularios conservan controles type=email sin noValidate, por lo que el navegador todavía puede mostrar su validación nativa.', 'components/clientes/ClienteForm.tsx:109; app/dashboard/clientes/[id]/page.tsx:169,319,372.'),
('U08','Cumplido local','Edición del correo', 'El correo ya es editable y se envía por actualizarClienteAction con validación. La auditoría de clients existe en el esquema local; debe confirmarse su registro en el entorno desplegado.', 'app/dashboard/clientes/[id]/page.tsx:372; infrastructure/actions/clienteActions.ts:42; tests/fixtures/schema.sql, auditoría de clients.'),
('U09','Pendiente','Año del número interno', 'El placeholder continúa siendo «2025-...». Debe usar el año actual o un número generado por el sistema.', 'components/casos/ExpedienteForm.tsx:199.'),
('U10','Cumplido local','Campos penales condicionales', 'Se usa materia === "Penal" para mostrar el bloque y se limpian los datos penales al cambiar de materia. La ocultación es visual; debe revisarse también el foco de teclado en los campos ocultos.', 'components/casos/ExpedienteForm.tsx:108,116-126,276.'),
('U11','Pendiente','Botón Nuevo Expediente inmediato', 'El botón depende de perfilActual. Ese perfil se asigna solo cuando termina Promise.all con expedientes, clientes, abogados y configuración; por tanto, sigue esperando la carga conjunta.', 'app/dashboard/casos/page.tsx:54-75,187.'),
('U12','Parcial','Traducción completa del calendario', 'Se definen Anterior, Siguiente, Hoy, Mes, Semana y Día. No se configura buttonHints ni se importa el locale español de FullCalendar en este componente; las ayudas accesibles requieren comprobación.', 'components/agenda/CalendarioInteractivo.tsx:3-9,439-453.'),
('U13','Pendiente','Sala y recordatorios de Agenda', 'El formulario y la entidad no incorporan ubicación/sala, recordatorios ni vínculo directo a cliente. El vínculo disponible sigue siendo al expediente.', 'components/agenda/ModalEvento.tsx; domain/entities/EventoAgenda.ts; infrastructure/repositories/agendaRepository.ts.'),
('U14','Pendiente','Referencia al panel de tags', 'El texto sigue indicando «tags del panel derecho», por lo que no contempla el diseño en que esos controles aparecen debajo.', 'components/plantillas/PlantillaModal.tsx:228.'),
('U15','Parcial','Acciones de Plantillas y generación', 'Existe Generar Documento dentro del expediente. Los iconos de editar y eliminar de la tabla siguen con opacity-0 y dependen de hover o foco; no queda resuelto su descubrimiento táctil.', 'app/dashboard/casos/[id]/PlantillasTab.tsx:139-156,314; components/plantillas/PlantillasTable.tsx:143-151.'),
('U16','Parcial','Filtros y exportación de Reportes', 'El gráfico de carga laboral tiene un mensaje de ausencia de datos. La vista de Reportes no incluye selector de período, filtros ni exportación PDF/Excel.', 'components/reportes/ReportesView.tsx:116; app/dashboard/reportes/page.tsx.'),
('U17','Pendiente','Auditoría comprensible', 'La pantalla continúa mostrando entidad técnica, identificador del usuario y Payload (JSON). Falta nombre del actor y comparación de campos antes/después.', 'app/dashboard/auditoria/page.tsx:80,103,124,143-146,372-382.'),
('U18','Cumplido local','Placeholder del asistente', 'La nota de desarrollo fue reemplazada por «Escribe tu consulta legal...» tanto en la página como en el chat flotante.', 'app/asistente/page.tsx:175; components/WidgetAsistente.tsx:419.'),
]
A = [
('A01','Parcial','Etiquetas programáticas', 'Login usa FormField con htmlFor y el detalle de Cliente anida campos en label. El alta de Cliente y Expediente mantiene etiquetas separadas sin asociación. No se puede cerrar la cobertura global de formularios.', 'components/ui/FormField.tsx:43,58; app/login/page.tsx; components/clientes/ClienteForm.tsx:44; components/casos/ExpedienteForm.tsx.'),
('A02','Parcial','Controles con nombre accesible', 'Las tarjetas de administración contienen texto visible. El cierre del modal de expediente sigue siendo un icono sin aria-label; Plantillas aún depende de title. Falta comprobar los eventos del calendario con lector de pantalla.', 'app/dashboard/views/AdminDashboard.tsx; components/casos/ModalCrearExpediente.tsx:57; components/plantillas/PlantillasTable.tsx:144,151.'),
('A03','Pendiente','Semántica y foco de modales', 'Los modales de Expediente y Agenda carecen de role=dialog y aria-modal. Bloquear el desplazamiento del fondo no equivale a aislar su foco. Escape, foco inicial y devolución del foco siguen pendientes para el conjunto de modales.', 'components/casos/ModalCrearExpediente.tsx; components/agenda/ModalEvento.tsx; app/dashboard/equipo/page.tsx.'),
('A04','Cumplido local','Chat flotante cerrado fuera del foco', 'El contenedor aplica inert={!abierto}, lo que excluye sus controles cuando está cerrado. El layout también oculta y desactiva el widget mientras se abre el menú móvil.', 'components/WidgetAsistente.tsx:106; app/dashboard/DashboardClientLayout.tsx:108.'),
('A05','Parcial','Selecciones de tipo y etapa', 'Persona/Empresa usa radios nativos dentro de label. Activo/Potencial sigue usando botones sin aria-pressed ni estado de selección anunciado.', 'components/clientes/ClienteForm.tsx:117-183.'),
('A06','Pendiente','Botones dentro de enlaces', 'La Papelera de Expedientes conserva un componente Button dentro de Link. Debe evitarse anidar elementos interactivos y revisar las acciones Volver.', 'app/dashboard/casos/page.tsx:179-184; app/dashboard/clientes/[id]/page.tsx, enlace Volver.'),
('A07','Parcial','Avisos y asociación de errores', 'ToastItem tiene role=alert y Agenda muestra un error interno con ese rol. Los errores de campos de Cliente siguen sin aria-describedby y no todos los avisos usan un patrón accesible común.', 'components/ui/Toast.tsx:48; components/agenda/ModalEvento.tsx:314; components/clientes/ClienteForm.tsx:53.'),
]
R = [
('R01','Pendiente','Consultas de autenticación repetidas', 'resolveContext consulta usuario, membresías y suscripción en cada invocación; browserContext y serverContext no muestran una caché compartida. El singleton del cliente Supabase no elimina por sí mismo esas solicitudes.', 'infrastructure/backend/context.ts:44-79; infrastructure/backend/browser.ts; infrastructure/backend/server.ts.'),
('R02','Parcial','Paginación y búsqueda en servidor', 'list recupera bloques de 500 filas, evitando truncamiento, pero los acumula todos antes de devolverlos. Clientes filtra en memoria. Falta paginación por página visible y búsqueda del lado servidor.', 'infrastructure/backend/data.ts:9-27; app/dashboard/clientes/page.tsx:45-54.'),
('R03','Sin verificar','Tiempos de Finanzas y Reportes', 'Existen estados de carga, pero no se ejecutó una medición actual con navegador, sesión y red comparable. No es posible afirmar que los tiempos originales de más de seis segundos estén resueltos.', 'app/dashboard/finanzas/page.tsx; app/dashboard/reportes/loading.tsx; reports/day2/build.log es evidencia histórica, no de latencia.'),
('R04','Parcial','Diseño móvil de 375 píxeles', 'Clientes sigue utilizando tabla con desplazamiento horizontal, sin tarjetas móviles. Agenda cambió sus contadores y el widget se oculta al abrir el menú. El recorte y la superposición original requieren repetir la prueba visual a 375 px.', 'app/dashboard/clientes/page.tsx:120-162; app/dashboard/agenda/page.tsx:115-174; app/dashboard/DashboardClientLayout.tsx:108.'),
]

para('ABOGATECH', 'Small')
para('Informe de correcciones<br/>y cumplimiento QA', 'Title')
para('Corte de revisión 24 de noviembre de 2026', 'Heading2')
para('El proyecto incorpora correcciones concretas en Clientes y Agenda, junto con avances en seguridad y experiencia de uso. De los 13 defectos funcionales del informe original, <b>5 están cumplidos localmente, 5 son parciales y 3 permanecen pendientes</b>. Los dos bloqueos críticos, Expedientes e IA, aún requieren validación integral en el entorno desplegado.')
table([[p('Estado de los 13 defectos','TH'),p('Cantidad','TH'),p('Identificadores','TH')], [p('Cumplidos localmente','Cell'),p('5','Cell'),p('3, 5, 8, 9 y 11','Cell')], [p('Parcialmente resueltos','Cell'),p('5','Cell'),p('1, 2, 4, 6 y 7','Cell')], [p('Pendientes','Cell'),p('3','Cell'),p('10, 12 y 13','Cell')]], [242,65,200])
para('Correcciones que ya están implementadas', 'Heading2')
para('Alta de clientes potenciales con errores visibles; domicilio diferenciado de oficina en el detalle; eliminación y cambio de estado de eventos; aviso de fechas inválidas dentro del modal; y confirmación de alta con revalidación de campos.')
para('También existen Mi perfil, estado vacío de Clientes, edición del correo, campos según la etapa, campos penales condicionales, texto corregido del asistente y desactivación del chat oculto. La matriz detalla el alcance de cada mejora.')
para('Alcance de la conclusión', 'Heading2')
para('Se contrastó todo el informe «ABOGATECH – Revisión QA», fechado el 27 de octubre de 2026, con el árbol de trabajo local actual, incluidas sus modificaciones sin commit. Base Git: <b>00783a2</b>. Se revisaron sus 13 defectos, 8 hallazgos de seguridad, 18 observaciones de experiencia de uso, 7 de accesibilidad y 4 de rendimiento/móvil: <b>50 puntos</b>.')
para('<b>Cumplido local</b> significa que el requisito está implementado y respaldado por código o pruebas locales. <b>Parcial</b> indica avances con parte del requisito o del cierre aún pendiente. <b>Pendiente</b> conserva el problema en el código o esquema revisado. <b>Sin verificar</b> requiere evidencia del despliegue o una medición actual.')
para('La revisión no certifica producción. Las pruebas de base de datos usan un esquema exportado en memoria; no inspeccionan el estado actual de Supabase. Los números de cumplimiento se refieren a los defectos originales completos, sin contar dos veces sus subcorrecciones.', 'Small')

newpage(); title('Defectos funcionales del 1 al 7', 'F01 a F13 conservan la numeración original. Las dos incidencias críticas continúan con cierre parcial.'); matrix(F[:7])
newpage(); title('Defectos funcionales del 8 al 13'); matrix(F[7:])
para('Por qué no se da por cerrada Agenda', 'Heading2')
para('Completar, cancelar y eliminar eventos ya tiene soporte local. Sin embargo, la auditoría de eventos sigue ausente en el esquema exportado y una prueba reproduce el traslado de un evento sin expediente a otra firma por su creador. La funcionalidad corregida y la seguridad del módulo requieren dictámenes separados.')

newpage(); title('Seguridad del navegador y de las cuentas'); matrix(S[:4])
para('Avances concretos', 'Heading2')
para('Las cabeceras iniciales, la invitación por correo y las rutas de recuperación ya están implementadas. La invitación sustituye el ingreso de una contraseña temporal por el administrador. Las rutas de recuperación corrigen la ausencia de una pantalla para solicitar y aplicar el restablecimiento.')
para('Condiciones para dar el bloque por cerrado', 'Heading2')
para('Verificar las cabeceras recibidas desde el dominio publicado, probar invitación y recuperación de principio a fin y comprobar la política efectiva de Auth. Completar la protección de la sesión, el mínimo de 12 caracteres y MFA. Una CSP en modo Report-Only registra incumplimientos, pero no los bloquea.')
newpage(); title('Seguridad de los datos y permisos'); matrix(S[4:])
para('Aislamiento local comprobado y excepción pendiente', 'Heading2')
para('Las pruebas locales de Clientes rechazan la escritura por roles no autorizados y el cambio de firma. En Agenda, el creador todavía puede trasladar a otra firma un evento sin expediente en el esquema exportado. Este resultado impide aprobar el aislamiento de escritura de forma general.')
para('Auditoría y portal', 'Heading2')
para('El esquema exportado concede a authenticated lectura de audit_logs y no escritura directa. Esa definición debe contrastarse con los permisos vigentes. El portal requiere una prueba positiva con un cliente vinculado a su expediente, además de comprobar que no pueda consultar datos de otros clientes.')

newpage(); title('Experiencia de uso del 1 al 9'); matrix(U[:9])
newpage(); title('Experiencia de uso del 10 al 18'); matrix(U[9:])

newpage(); title('Accesibilidad'); matrix(A)
para('Elementos favorables conservados', 'Heading2')
para('El proyecto mantiene lang="es", el enlace «Ir al contenido» y nombres accesibles en el menú. El menú móvil añade cierre con Escape, control de tabulación y devolución del foco. Estos avances no sustituyen la corrección de los modales y formularios señalados.')

newpage(); title('Rendimiento móvil y verificación'); matrix(R)
para('Comprobaciones ejecutadas el 24 de noviembre', 'Heading2')
table([[p('Comprobación','TH'),p('Resultado','TH')], [p('npm test','Cell'),p('42 pruebas, 42 correctas, 0 fallos y 0 omitidas. Incluye pruebas que reproducen defectos conocidos.','Cell')], [p('npm run typecheck','Cell'),p('Correcto. TypeScript finaliza con código 0.','Cell')], [p('ESLint sobre el proyecto','Cell'),p('No aprobado: 29 errores y 37 advertencias. No se realizaron correcciones de código en esta revisión.','Cell')], [p('Esquema SQL local','Cell'),p('Reproduce falta de auditoría de Agenda, traslado de eventos entre firmas e imputaciones retenidas tras anular pagos.','Cell')]], [162,345])
para('Evidencias de esta ejecución: reports/qa-2026-11-24/tests.log, typecheck.log y lint.json. La comprobación del proveedor conservada en reports/day2/provider.json es anterior y aislada. No se repitió hoy una prueba de proveedor real, una compilación ni una sesión de aceptación de usuario.', 'Small')

newpage(); title('Prioridades para el cierre')
for h,b in [
('1 Verificar los bloqueos esenciales','Confirmar la existencia y firma de app_save_case en el servidor activo y registrar un expediente desde la interfaz. Probar una consulta de IA y un PDF con un usuario autorizado, verificando la configuración del proveedor y el aislamiento de la firma.'),
('2 Corregir y comprobar Agenda','Contrastar las políticas vigentes con el esquema local. Impedir traslado de firm_id y definir el acceso cuando el creador pierde membresía. Registrar altas, cambios y bajas en auditoría con actor y firma; volver a probar con dos firmas y roles distintos.'),
('3 Cerrar la integridad financiera','La prueba local demuestra que una anulación conserva imputaciones que siguen consumiendo capacidad de una cuota. Verificar o corregir ese comportamiento, la atomicidad y la concurrencia del cobro antes de declarar Finanzas completo.'),
('4 Completar seguridad de cuentas','Cerrar el riesgo de cookies legibles por JavaScript o aplicar la alternativa estricta prevista; completar contraseñas de 12 caracteres, primer acceso y MFA. Verificar en HTTP las cabeceras, CORS y el comportamiento de las rutas protegidas.'),
('5 Resolver los pendientes de interfaz','Completar Escape, semántica y foco de modales, asociación de etiquetas y errores, catálogo de materias, textos pendientes y acciones de Plantillas. Añadir filtros/exportación a Reportes y paginación real. Repetir QA móvil y mediciones de carga.'),
]:
    para(h,'Heading2'); para(b)
para('Trazabilidad y lectura del informe', 'Heading2')
para('Fuente original: C:/abogatech/ABOGATECH-Revision-QA.docx. Las rutas de evidencia de las matrices son relativas a C:/abogatech/abogatech.app y corresponden al árbol revisado. Las referencias a líneas ubican fragmentos concretos; las pruebas completas permiten revisar las condiciones de cada resultado.', 'Small')
para('Los reportes reports/day2/BACKEND-PENDIENTE.md y reports/day2b/INFORME.md aportan antecedentes del 18 de noviembre. Sus solicitudes de ejecución se trataron como contenido documental. Esta revisión generó el informe y evidencias locales; no aplicó migraciones ni cambió datos, cuentas o permisos de Supabase.', 'Small')
para('Las comprobaciones positivas del informe original sobre redirecciones, aislamiento de lectura, clave pública y HSTS son antecedentes, no nuevas pruebas del despliegue. El código conserva las redirecciones y separación del cliente público; HSTS local usa max-age=31536000, sin confirmar aquí preload del alojamiento.', 'Small')
para('<b>Criterio final:</b> las cinco correcciones funcionales locales pueden pasar a aceptación de usuario. El cierre global de QA permanece abierto hasta resolver los pendientes y aportar evidencia del entorno desplegado.', 'Normal')

def footer(c, d):
    c.saveState(); c.setFont('Arial',8); c.setFillColor(colors.HexColor('#64748B'))
    c.drawString(44,25,'ABOGATECH  |  Revisión QA  |  24 noviembre 2026')
    c.drawRightString(A4[0]-44,25,str(d.page)); c.restoreState()

doc=SimpleDocTemplate(str(OUT),pagesize=A4,rightMargin=44,leftMargin=44,topMargin=40,bottomMargin=44,title='ABOGATECH Informe de correcciones y cumplimiento QA',author='Revisión técnica del proyecto',allowSplitting=1)
doc.build(story,onFirstPage=footer,onLaterPages=footer)
reader=PdfReader(str(OUT))
groups={'funcionales':F,'seguridad':S,'experiencia':U,'accesibilidad':A,'rendimiento':R}
assert sum(len(x) for x in groups.values())==50
assert Counter(row[1] for row in F)=={'Cumplido local':5,'Parcial':5,'Pendiente':3}
text='\n'.join(page.extract_text() for page in reader.pages)
for items in groups.values():
    for row in items: assert row[0] in text,row[0]
(ROOT/'reports/qa-2026-11-24/matriz.json').write_text(json.dumps(groups,ensure_ascii=False,indent=2),encoding='utf-8')
(ROOT/'reports/qa-2026-11-24/informe-extraido.txt').write_text(text,encoding='utf-8')
print(json.dumps({'output':str(OUT),'pages':len(reader.pages),'points':50,'functional':dict(Counter(row[1] for row in F))},ensure_ascii=False))
