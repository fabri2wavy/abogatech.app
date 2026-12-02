from pathlib import Path
import json
from collections import Counter
from html import escape
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = ROOT / 'output/pdf/ABOGATECH-Revision-17-Observaciones-2026-12-01.pdf'
L='Cumplido local'; V='Validación final'; D='Aplicar SQL'; P='Cambios pendientes'
rows = [
('F01',V,'Crear expedientes',
 'Los metadatos aportados el 30/11 contienen app_save_case; la prueba SQL local con esas definiciones pasa. La ausencia de la función ya no es una brecha acreditada.',
 'Crear y recuperar un expediente desde la aplicación con una cuenta de prueba, comprobando permisos y persistencia en el proyecto conectado.',
 'evidencia-remota.json; tests/qa-nov30-database.test.ts'),
('F02',V,'ABOGATECH IA',
 'El 30/11 el proveedor respondió al chat y leyó el contenido de un PDF sintético. Existe validación de sesión y rol en la ruta de la aplicación.',
 'Recorrido completo con sesión, chat y adjunto; verificar la configuración del hosting si se desea cerrar producción. El endpoint añade contexto de expedientes: usar datos de prueba.',
 'reports/qa-2026-11-30/provider.json; app/api/asistente/route.ts'),
('F04',D,'Finanzas y anulación de pagos',
 'app_create_agreement aparece en la evidencia remota. La propuesta SQL local permite reemplazar un pago anulado conservando sus imputaciones históricas y añade bloqueos de filas.',
 'Aplicar la corrección de anulación e imputaciones, y validar el circuito financiero real. La prueba en memoria no acredita despliegue ni concurrencia entre sesiones.',
 'APLICAR-CORRECCIONES-BACKEND.sql; tests/qa-nov30-database.test.ts'),
('F06',L,'Teléfono y C.I. boliviana',
 'La validación exige número de C.I., admite complemento separado por guion y mantiene Expedido aparte. Rechaza formatos alfabéticos extranjeros; el teléfono exige al menos siete dígitos.',
 'Brecha de formato atendida y cubierta por pruebas. Es validación sintáctica; no consulta ni certifica identidad ante SEGIP.',
 'domain/validation/cliente.ts; tests/qa-nov30.test.ts'),
('F07',L,'Área del cliente',
 'Conforme a tu aclaración, el área se selecciona como materia del expediente. El detalle del cliente muestra las áreas de sus expedientes, sin duplicar un campo libre en Clientes.',
 'La brecha se resuelve con el criterio funcional acordado. No corresponde exigir una nueva columna de área en clients.',
 'app/dashboard/clientes/[id]/page.tsx; components/casos/ExpedienteForm.tsx'),
('S03',V,'Invitaciones y contraseñas',
 'La invitación se envía por correo. La aceptación pide establecer contraseña; existe una regla compartida de 12 a 128 caracteres. La configuración local fija mínimo 12.',
 'Confirmar el mínimo en Supabase Auth remoto y probar invitación, establecimiento de contraseña y acceso. config.toml local no cambia el proyecto remoto.',
 'domain/validation/password.ts; infrastructure/actions/firmaActions.ts; supabase/config.toml'),
('S04',V,'Recuperación y MFA',
 'Existen recuperación, alta TOTP, verificación del código y pantalla de Seguridad. Middleware y contexto comprueban el segundo factor para usuarios que lo tienen configurado.',
 'Verificar correo de recuperación, alta con autenticador, salida y nuevo ingreso con TOTP. Confirmar ajustes remotos. No se acredita exigencia de MFA mediante políticas SQL.',
 'components/auth/MfaPanel.tsx; infrastructure/repositories/mfaRepository.ts; middleware.ts'),
('S05',D,'Permisos y aislamiento entre firmas',
 'La propuesta exige membresía activa para acceder a Agenda e impide cambiar firma, creador o identidad del evento. La prueba local rechaza traslado de evento y acceso del creador suspendido.',
 'Aplicar SQL y repetir la matriz de permisos con administrador, abogado y cliente de dos firmas; incluir inserción, actualización, cambio de rol y protección de auditoría.',
 'APLICAR-CORRECCIONES-BACKEND.sql; tests/qa-nov30-database.test.ts'),
('S07',P,'Longitud y validación de entradas',
 'Clientes valida longitudes en servidor; varios formularios, IA y contraseñas tienen límites. Se observan nuevos maxLength en Equipo, Perfil y formularios secundarios.',
 'Completar validación fuera de la interfaz: actualizarMiembroAction transmite campos al RPC sin validar longitudes; actualizarPerfilPropio escribe directamente. Verificar restricciones equivalentes en BD.',
 'infrastructure/actions/equipoActions.ts; infrastructure/repositories/usuarioRepository.ts'),
('S08',V,'Portal y recuperación del cliente',
 'El restablecimiento exige administrador y cuenta portal vinculada; usa el correo real de esa cuenta. La prueba SQL local comprueba acceso del cliente a su caso y exclusión de otro.',
 'Repetir con una cuenta real de prueba del portal y comprobar correo de recuperación, caso propio y rechazo de casos ajenos en el proyecto conectado.',
 'infrastructure/repositories/clientePortalRepository.ts; tests/qa-nov30-database.test.ts'),
('U16',L,'Reportes, filtros y exportación',
 'Hay período y moneda; se excluyen pagos anulados y no se mezclan monedas. La prueba autenticada del 30/11 validó fechas invertidas, consulta, libro Excel y contenido de impresión.',
 'Cumplido local con PDF mediante «Imprimir o guardar PDF». No hay descarga directa de un archivo PDF. Falta conciliación de cifras reales si se exige cierre de producción.',
 'components/reportes/ReportesPeriodo.tsx; reports/qa-2026-11-30/reporte-browser.json'),
('A01',V,'Etiquetas de formularios',
 'Se asociaron etiquetas en Clientes, Expedientes, Equipo, Perfil y formularios secundarios. El formulario de alta de cliente no presentó campos sin nombre en la prueba del 30/11.',
 'Completar inventario y recorrido de todos los estados de formularios secundarios, incluidos campos dinámicos y condicionales. La prueba de un formulario no certifica cobertura global.',
 'components/ui/FormField.tsx; components/ui/SelectField.tsx; browser-verificado.json'),
('A02',V,'Nombres accesibles de controles',
 'Los controles de cierre y de Plantillas tienen nombres accesibles; los eventos del calendario reciben aria-label. Se observan nombres añadidos en controles financieros.',
 'Verificar controles dinámicos, eventos de calendario y acciones de tablas con tecnología de asistencia. El código y las capturas por sí solos no cierran esta comprobación.',
 'components/plantillas/PlantillasTable.tsx; components/agenda/CalendarioInteractivo.tsx'),
('A03',V,'Modales, foco y teclado',
 'El hook compartido contiene Tab y Shift+Tab, aísla el fondo, cierra el modal superior con Escape y devuelve el foco. La prueba de navegador del componente pasó, incluso con modales anidados.',
 'El defecto del hook está corregido. Falta acreditar que todos los diálogos reales lo aplican correctamente, incluidos confirmaciones, carga, errores y apertura condicional.',
 'components/ui/useModalDialog.ts; reports/qa-2026-11-30/modal-browser.json'),
('A07',P,'Errores y avisos accesibles',
 'FormField y SelectField relacionan errores; Clientes usa aria-describedby; varios avisos y los de Perfil usan alert/status.',
 'Registrar gasto todavía muestra formError en un div sin role=alert ni región live. Unificar avisos y vincular los errores de campos restantes antes de cerrar el hallazgo.',
 'app/dashboard/casos/[id]/FinanzasTab.tsx, bloque ModalRegistrarGasto; components/ui/FormField.tsx'),
('R02',P,'Búsqueda y paginación en servidor',
 'Clientes tiene búsqueda en Supabase, conteo y páginas de 25 filas. La función list evita truncamiento al recuperar bloques.',
 'Agenda y Equipo siguen acumulando listas completas y filtrando en memoria. Implementar consultas por rango/página y búsqueda remota para esos listados y probar volumen.',
 'infrastructure/repositories/clienteRepository.ts; agendaRepository.ts; equipoRepository.ts'),
('R04',V,'Diseño móvil a 375 píxeles',
 'La evidencia del 30/11 registra ocho pantallas sin desbordamiento. Clientes usa tarjetas; la IA móvil se abre desde la barra superior y el widget se oculta durante modales.',
 'Validar calendario con eventos reales de prueba, textos largos, estado Completado y avisos; repetir las pantallas afectadas por cambios posteriores. No hay cierre visual global acreditado.',
 'reports/qa-2026-11-30/browser-verificado.json; DashboardClientLayout.module.css'),
]
records=[dict(zip(['id','estado','tema','avance','falta','evidencia'],r)) for r in rows]
counts=dict(Counter(r['estado'] for r in records))
assert len(records)==17 and counts=={V:9,D:2,L:3,P:3}
(HERE/'matriz-17.json').write_text(json.dumps({'fecha':'2026-12-01','alcance':'Revisión local; evidencia remota aportada el 30/11, sin confirmar cambios posteriores en producción.','resumen':counts,'observaciones':records},ensure_ascii=False,indent=2),encoding='utf-8')
(HERE/'verificacion.json').write_text(json.dumps({'fecha':'2026-12-01','typecheck':'aprobado','pruebas':49,'aprobadas':49,'fallidas':0,'omitidas':0,'observacion':'La suite incluye reproducción de defectos del esquema original y pruebas separadas de la propuesta corregida; pasar la suite no demuestra despliegue.'},ensure_ascii=False,indent=2),encoding='utf-8')

styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleQA',fontName='Helvetica-Bold',fontSize=24,leading=28,textColor=colors.HexColor('#17354e'),spaceAfter=14))
styles.add(ParagraphStyle(name='SectionQA',fontName='Helvetica-Bold',fontSize=15,leading=19,textColor=colors.HexColor('#17354e'),spaceAfter=12))
styles.add(ParagraphStyle(name='BodyQA',fontName='Helvetica',fontSize=10,leading=15,spaceAfter=10))
styles.add(ParagraphStyle(name='CellQA',fontName='Helvetica',fontSize=9,leading=12,spaceAfter=0))
styles.add(ParagraphStyle(name='SmallQA',fontName='Helvetica',fontSize=8,leading=11,textColor=colors.HexColor('#526273'),spaceAfter=7,wordWrap='CJK'))
def para(text,style='BodyQA'): return Paragraph(text,styles[style])
story=[]
def heading(title): story.extend([para(title,'SectionQA'),Spacer(1,3)])
def table(items):
 data=[[para('<b>ID / tema</b>','CellQA'),para('<b>Estado</b>','CellQA'),para('<b>Evidencia y condición de cierre</b>','CellQA')]]
 for r in items:
  detail='<b>Avance.</b> '+escape(r['avance'])+'<br/><br/><b>Cierre.</b> '+escape(r['falta'])
  detail+='<br/><br/><font size="7.5" color="#526273">'+escape(r['evidencia'])+'</font>'
  data.append([para('<b>'+r['id']+'</b><br/>'+escape(r['tema']),'CellQA'),para(r['estado'],'CellQA'),para(detail,'CellQA')])
 t=Table(data,colWidths=[84,76,351],repeatRows=1,hAlign='LEFT')
 t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#e7eef5')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),8),('RIGHTPADDING',(0,0),(-1,-1),8),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8),('LINEBELOW',(0,0),(-1,0),1,colors.HexColor('#17354e')),('LINEBELOW',(0,1),(-1,-1),.4,colors.HexColor('#cbd5df')),('ROWBACKGROUNDS',(0,1),(-1,-1),[colors.white,colors.HexColor('#f7f9fb')])]))
 story.append(t)

story += [para('ABOGATECH<br/>Revisión de las 17 observaciones','TitleQA'),para('Corte: 1 de diciembre de 2026 | Revisión del PDF del 24/11/2026','SmallQA')]
story.append(para('Las 17 observaciones del PDF eran <b>avances parciales</b>. El informe también contiene otros siete puntos pendientes o sin verificar, que no se incorporan a este grupo. Se contrastaron las cinco páginas del PDF, el código actual, las pruebas locales y la evidencia conservada del 30/11.'))
summary=Table([[para('<b>3</b><br/>Cumplidos<br/>localmente','BodyQA'),para('<b>9</b><br/>Validación<br/>final pendiente','BodyQA'),para('<b>2</b><br/>Aplicación SQL<br/>pendiente','BodyQA'),para('<b>3</b><br/>Cambios de código<br/>pendientes','BodyQA')]],colWidths=[127.75]*4)
summary.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),colors.HexColor('#edf3f8')),('VALIGN',(0,0),(-1,-1),'TOP'),('LEFTPADDING',(0,0),(-1,-1),12),('TOPPADDING',(0,0),(-1,-1),12),('BOTTOMPADDING',(0,0),(-1,-1),8)]))
story.extend([summary,Spacer(1,17)])
heading('Qué se puede dar por cumplido localmente')
story.append(para('<b>F06:</b> formato de C.I. boliviana y teléfono. <b>F07:</b> área como materia del expediente, según tu aclaración. <b>U16:</b> filtros, Excel y salida a PDF mediante impresión. Estos cierres no certifican el comportamiento del hosting publicado.'))
heading('Trabajo necesario para cerrar los restantes')
for text in [
 '<b>1. Código:</b> completar límites en servidor (S07), avisos accesibles (A07) y paginación de Agenda y Equipo (R02). No hace falta aportar credenciales para trabajar en esos cambios.',
 '<b>2. Base de datos:</b> revisar y aplicar el SQL preparado para anulación e imputación de pagos (F04) y permisos de Agenda (S05). Hay un archivo de reversión; no se dispone de evidencia de aplicación en producción.',
 '<b>3. Validación:</b> comprobar los nueve recorridos restantes. Se necesitan cuentas de prueba de administrador, abogado y cliente en dos firmas; confirmación de los ajustes remotos de contraseñas/MFA y acceso al correo de prueba. Inicia sesión tú; no envíes contraseñas ni tokens.',
]: story.append(para(text))
heading('Resultado de la comprobación actual')
story.append(para('<b>TypeScript: aprobado. Pruebas: 49/49 aprobadas, cero fallos y cero omitidas.</b> Ejecutadas nuevamente el 01/12. Las pruebas SQL funcionan en memoria; algunas reproducen defectos del esquema original y otras validan la propuesta corregida. Su aprobación no demuestra que el SQL esté desplegado.'))
story.append(para('Las pruebas visuales, de proveedor de IA y de exportación citadas son del 30/11. Esta revisión no las presenta como nuevas ejecuciones del 01/12. No se modificó producción durante esta revisión.','SmallQA'))
story.append(PageBreak()); heading('1. Funcionalidad | 5 observaciones');table(records[:5])
story.append(PageBreak()); heading('2. Seguridad | 5 observaciones');table(records[5:10])
story.append(PageBreak()); heading('3. Reportes y accesibilidad | primera parte');table(records[10:14])
story.append(PageBreak()); heading('3. Continuación | avisos y rendimiento');table(records[14:])
story.extend([Spacer(1,20),para('Prioridad de trabajo','SectionQA'),para('Completar primero S07, A07 y R02 en el código. Después aplicar y verificar las correcciones de F04 y S05 en Supabase. Finalmente ejecutar los recorridos de aceptación pendientes, registrando por observación el resultado y la evidencia. Una validación fallida devuelve ese punto a corrección; no se cierra por la sola existencia del código.')])
story.append(PageBreak());heading('4. Evidencia, límites y archivos de aplicación')
for title,body in [
 ('Documento de referencia','ABOGATECH-Informe-Revisiones-y-Cumplimiento-2026-11-24.pdf, 5 páginas. Parciales: F01, F02, F04, F06, F07; S03, S04, S05, S07, S08; U16; A01, A02, A03, A07; R02, R04.'),
 ('Reglas acordadas contigo','Uso local con Supabase de producción; identificación solo C.I. boliviana; área seleccionable a nivel de expediente. Por ello F07 no requiere añadir una columna al cliente.'),
 ('Código y pruebas del 01/12','C:/abogatech/abogatech.app. Se revisaron repositorios, acciones, validadores, modales y páginas afectadas. npm run typecheck y npm test terminaron correctamente. Matriz y constancia: reports/qa-2026-12-01/matriz-17.json y verificacion.json.'),
 ('Evidencia del 30/11','Carpeta reports/qa-2026-11-30: evidencia-remota.json, provider.json, modal-browser.json, browser-verificado.json y reporte-browser.json. El recorrido general terminó con un error del mecanismo de guardado de descargas; la prueba posterior de Reportes pasó y verificó el libro generado y la impresión. No se cuenta el recorrido general como aprobado de principio a fin.'),
 ('SQL preparado, pendiente de despliegue acreditado','reports/qa-2026-11-30/APLICAR-CORRECCIONES-BACKEND.sql. Verifica que tres funciones sigan coincidiendo con las definiciones aportadas, aplica cambios en una transacción y limita la espera por bloqueos. Si detecta diferencias, hay que revisar de nuevo el esquema, sin retirar el control.'),
 ('Reversión','reports/qa-2026-11-30/REVERTIR-CORRECCIONES-BACKEND.sql restaura las definiciones anteriores y sus defectos. No debe interpretarse como una mejora ni ejecutarse de forma automática.'),
 ('Qué no se certifica','No se acredita cierre integral de los 17, despliegue de las correcciones, equivalencia de toda la base remota con el esquema de pruebas, concurrencia financiera entre sesiones ni certificación completa de accesibilidad. Los nueve pendientes de validación pueden revelar ajustes adicionales.'),
 ('Otros siete puntos del PDF','F10, S02, S06, U13, U17, R01 y R03 son un grupo distinto. Esta revisión no vuelve a certificar los otros 33 elementos del informe original ni recalcula el cumplimiento global de los 50.'),
]:
 story.append(para('<b>'+title+'</b>'))
 story.append(para(escape(body),'SmallQA'))

def footer(canvas,doc):
 canvas.saveState();canvas.setStrokeColor(colors.HexColor('#cbd5df'));canvas.line(42,36,A4[0]-42,36)
 canvas.setFont('Helvetica',8);canvas.setFillColor(colors.HexColor('#526273'))
 canvas.drawString(42,23,'ABOGATECH | Revisión técnica | 01/12/2026')
 canvas.drawRightString(A4[0]-42,23,str(doc.page));canvas.restoreState()
OUT.parent.mkdir(parents=True,exist_ok=True)
SimpleDocTemplate(str(OUT),pagesize=A4,rightMargin=42,leftMargin=42,topMargin=40,bottomMargin=48,title='ABOGATECH - Revisión de 17 observaciones - 01/12/2026',author='ABOGATECH').build(story,onFirstPage=footer,onLaterPages=footer)
print(str(OUT));print(counts)
