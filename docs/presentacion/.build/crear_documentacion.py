from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
from xml.sax.saxutils import escape
import json, struct, textwrap, base64

ROOT=Path(__file__).resolve().parents[3]
BUILD=Path(__file__).parent
OUT=BUILD.parent/'entrega'/'LLL_Hub_Documentacion.pptx'
P='http://schemas.openxmlformats.org/presentationml/2006/main'
A='http://schemas.openxmlformats.org/drawingml/2006/main'
R='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PR='http://schemas.openxmlformats.org/package/2006/relationships'
BG='0B1020'; FG='F5F6FA'; MUTED='B7C0D5'; ACC='FF6B35'
slides=[]
def add(title, paragraphs=None, image=None, caption=None, cols=None, table=None, notes=''):
    slides.append(dict(title=title,paragraphs=paragraphs or [],image=image,caption=caption,cols=cols,table=table,notes=notes))

add('LLL Hub', ['Documentación de la plataforma','Guía de uso y administración','Lanzallamas · 29 de octubre de 2026'], notes='Documento basado en el repositorio local LLL_Hub. Titular y administrador de los servicios: Lanzallamas, según confirmación del solicitante. No contiene credenciales.')
add('Para qué sirve', ['LLL Hub centraliza las vacaciones, licencias y otras ausencias del equipo de Lanzallamas.','Cada colaborador puede solicitar tiempo, consultar sus saldos y seguir las respuestas.','Los administradores revisan solicitudes y organizan la disponibilidad del equipo.'], notes='Fuentes: app/page.tsx, components/auth/LoginExperience.tsx, components/layout/UserLayout.tsx. Alcance: plataforma de ausencias. El repositorio no contiene un módulo de productos.')
add('Qué incluye la plataforma', cols=[('Para el equipo',['Solicitudes de vacaciones, Home Office y licencias.','Saldos e historial de ausencias.','Notificaciones, conversaciones y perfil personal.']),('Para administración',['Aprobación o rechazo de solicitudes.','Directorio de personas y gestión de accesos.','Calendario del equipo, balances y políticas.'])], notes='Fuentes: app/absences, app/balances, app/profile, app/notifications, app/owner y components/dashboard/AbsenceConversation.tsx. También existen períodos bloqueados, adjuntos de salud y cumpleaños. No hay carga de productos en este proyecto.')
add('Usuarios y permisos', table=[['Rol','Qué puede hacer'],['Colaborador (user)','Crear y seguir sus solicitudes. Consultar balances y actualizar su perfil.'],['Administrador (owner)','Revisar solicitudes del equipo. Gestionar personas, balances, calendario y políticas.']], paragraphs=['Los permisos dependen del rol y de que la cuenta esté activa.'], notes='Fuentes: contexts/AuthContext.tsx, components/layout/UserLayout.tsx, app/api/absences/approve/route.ts. Owner es un rol operativo de la aplicación y no define la titularidad legal de los servicios.')
add('Ingreso a la plataforma', ['1. Abrí https://lll-hub.vercel.app/login.','2. Escribí tu email habilitado y tu contraseña.','3. Elegí “Ingresar al Hub”. El sistema abre la vista de tu rol.','Primer ingreso: escribí tu email y usá “¿La olvidaste?” para crear tu contraseña desde el correo recibido.','Si no recibís el mensaje, revisá spam y pedí al administrador que compruebe tu acceso.'], notes='Fuentes: .env.local (solo NEXT_PUBLIC_APP_URL, sin credenciales), components/auth/LoginExperience.tsx, contexts/AuthContext.tsx y app/post-login/page.tsx. URL configurada localmente, no auditada en producción. El navegador no permitió capturar esta pantalla.')
add('La vista del colaborador', ['El panel reúne solicitudes, calendario y días disponibles.','La campana muestra avisos. El menú permite ir a ausencias, balances y perfil.'], image='hero-dashboard.png', caption='Imagen de referencia incluida en el proyecto. La interfaz actual puede variar.', notes='Imagen: public/images/hero-dashboard.png. Es una composición visual del proyecto con capturas anteriores. Comportamiento actual contrastado con app/dashboard/page.tsx y components/dashboard/UserDashboardOverview.tsx. Los valores que aparecen son ejemplos históricos.')
add('Cómo crear una solicitud', ['1. Entrá a “Mis ausencias” y elegí “Nueva solicitud”.','2. Seleccioná el tipo y las fechas o el horario que corresponda.','3. Agregá contexto y los datos que pida el formulario.','4. Revisá el resumen y elegí “Enviar”.'], image='solicitud.png', caption='Captura de referencia anterior. Fechas y saldos ilustran el formulario.', notes='Fuentes: components/modals/NewAbsenceModal.tsx y app/absences/AbsencesPageClient.tsx. Imagen: public/images/solicitud.png. La versión actual incorpora subtipos, horarios, períodos bloqueados y selección de administradores a notificar según el caso. No interpretar los saldos de la captura como política vigente.')
add('Ejemplo de solicitud de vacaciones', ['Ejemplo ficticio: Ana quiere ausentarse del 9 al 13 de noviembre de 2026.','En “Nueva solicitud”, elige Vacaciones y selecciona ese período. Agrega “Vacaciones de noviembre” y envía.','Después comprueba que figure en “Mis ausencias” y revisa el estado.','La cantidad a descontar depende del saldo y de las reglas configuradas. El ejemplo no fija una política de días.'], notes='Ejemplo ficticio para explicar el flujo. Fuentes: components/modals/NewAbsenceModal.tsx, lib/vacations y lib/absencePolicies.ts. No se crearon registros ni se enviaron mensajes.')
add('Estados y seguimiento', ['Pendiente: la solicitud está en revisión. Mientras siga pendiente, la vista permite editarla o eliminarla.','Aprobado o rechazado: el colaborador puede consultar la decisión.','Las conversaciones dentro de la solicitud permiten aclarar dudas con administración.'], image='estado.png', caption='Captura de referencia: solicitud pendiente con acciones de edición.', notes='Fuentes: app/absences/AbsencesPageClient.tsx, components/dashboard/AbsenceConversation.tsx. Imagen: public/images/estado.png. El detalle y los controles pueden cambiar según el rol y el estado. Los mensajes pueden generar avisos por correo.')
add('Cómo aprobar o rechazar', ['1. Con rol owner, entrá a “Solicitudes” y filtrá “Pendientes”.','2. Revisá persona, tipo, fechas, comentario y adjunto si corresponde.','3. Usá la conversación si necesitás una aclaración.','4. Elegí “Aprobar” o “Rechazar”. El rechazo pide confirmación.','Una solicitud resuelta puede volver a revisión con “Marcar pendiente”.'], notes='Fuentes: app/owner/requests/page.tsx y app/owner/dashboard/OwnerDashboardPageClient.tsx. No se obtuvo una captura de la bandeja administrativa actual. Los textos de los botones provienen del código.')
add('Qué ocurre después de la decisión', ['El sistema guarda el estado, quién tomó la decisión y cuándo.','El colaborador puede consultar el resultado y recibir avisos.','Al aprobar, la integración intenta crear el evento en Google Calendar. Al rechazar o volver a pendiente, intenta quitarlo.'], image='aprobado.png', caption='Captura de referencia: una solicitud con estado aprobado.', notes='Fuentes: app/api/absences/approve/route.ts, lib/supabase/absences.ts, lib/google/createCalendarEvent.ts y deleteCalendarEvent.ts. Imagen: public/images/aprobado.png. El endpoint conserva la decisión aunque falle Calendar, por lo que un estado aprobado no demuestra sincronización correcta. El envío de correos depende de la configuración y del procesamiento de la cola.')
add('Cómo gestionar usuarios', ['1. Con rol owner, abrí “Usuarios” y elegí “Nueva pre-alta”.','2. Completá email, nombre opcional, rol y estado activo. Presioná “Agregar”.','3. En la fila de esa persona, elegí “Enviar acceso”.','4. Si ya tiene perfil, “Editar” permite actualizar sus datos. También podés cambiar rol y estado.','Ejemplo ficticio: alta de Ana Pérez como user para que gestione sus propias ausencias.'], notes='Fuente: app/owner/users/page.tsx y components/modals/EditProfileModal.tsx. La pre-alta habilita el email. Enviar acceso intenta invitar y, si la persona ya existe, envía recuperación de contraseña. Fuente: app/api/admin/send-access/route.ts. No se enviaron invitaciones reales. No se obtuvo captura del directorio actual.')
add('Administración de accesos', ['El directorio diferencia personas pendientes, registradas y perfiles sin pre-alta.','“Enviar acceso” permite reenviar la invitación o recuperación.','Desactivar una cuenta bloquea el ingreso de ese perfil. Revisá también el estado de su email habilitado.','El menú “Más” incluye “Archivar” y “Eliminar”. Antes de usarlos, verificá la persona y el efecto sobre sus registros.'], notes='Fuentes: app/owner/users/page.tsx, contexts/AuthContext.tsx, app/api/admin/archive-user/route.ts y app/api/admin/delete-user/route.ts. No se considera equivalente desactivar un perfil y deshabilitar su email de pre-alta. Los efectos de archivar y eliminar deben revisarse antes de operar.')
add('Balances y calendario', ['En balances podés consultar disponible, usado y reservado según el período y la política.','El owner puede revisar el balance anual por colaborador.','El calendario ayuda a ver ausencias del equipo y cumpleaños.'], image='balances.png', caption='Imagen de referencia del proyecto. Los importes de días no son una política vigente.', notes='Fuentes: components/balances/BalancesView.tsx, app/owner/balances/employees, app/owner/calendar/page.tsx y lib/supabase/birthdays.ts. Imagen: public/images/balances.png. Puede haber diferencias entre los rótulos y reglas de esta imagen anterior y la versión actual.')
add('Políticas, bloqueos y adjuntos', cols=[('Reglas de administración',['“Política de vacaciones” define el modelo de renovación y su vigencia.','“Períodos bloqueados” restringe fechas para vacaciones o Home Office.']),('Datos de cada solicitud',['Algunas licencias solicitan un día y un horario.','Los casos de salud que lo requieren permiten adjuntar una prescripción en JPG, PNG o WebP de hasta 10 MB.'])], notes='Fuentes: app/owner/vacation-policy/page.tsx, app/owner/blocked-periods/page.tsx, components/modals/NewAbsenceModal.tsx y lib/supabase/prescriptions.ts. Los adjuntos se guardan en medical-prescriptions y se consultan mediante enlaces temporales de 300 segundos. No se documentan reglas laborales como asesoramiento legal.')
add('Cómo fue construida', table=[['Parte','Tecnología y función'],['La web','Next.js y React muestran las pantallas. TypeScript ayuda a mantener el código.'],['El diseño','Tailwind CSS define estilos y adaptación a distintos tamaños de pantalla.'],['Los datos y el acceso','Supabase aporta base PostgreSQL, autenticación y almacenamiento de adjuntos.'],['La publicación','El proyecto incluye configuración de Vercel y una URL bajo vercel.app.']], notes='Fuentes: package.json, app, lib/supabase/client.ts, supabase/migrations, vercel.json y NEXT_PUBLIC_APP_URL. Versiones declaradas en package.json: Next.js 16.0.8, React 19.2.1, TypeScript ^5. Esta diapositiva describe lo encontrado en el proyecto, sin verificar la configuración de las consolas de producción.')
add('Estructura del proyecto', table=[['Carpeta','Qué contiene'],['app/','Pantallas y acciones del servidor, como aprobar o enviar acceso.'],['components/ y contexts/','Formularios, calendario y elementos compartidos. Estado de la sesión y las ausencias.'],['lib/','Reglas de vacaciones y conexiones con la base, correo y Google.'],['supabase/migrations/','Cambios versionados en la estructura y reglas de la base de datos.'],['public/ y docs/','Imágenes públicas y documentación.']], notes='Fuente: estructura del repositorio local. Presentación deliberadamente simple para una audiencia de gestión.')
add('Qué guarda la base de datos', cols=[('Operación del equipo',['Perfiles, roles y emails habilitados.','Solicitudes, fechas, estados y decisiones.','Mensajes, notificaciones y reglas de vacaciones.']),('Servicios y archivos',['Cola de correos para procesar envíos.','Datos de la conexión con Google Calendar.','Prescripciones en almacenamiento de archivos, vinculadas a la solicitud.'])], notes='Fuentes: lib/supabase, lib/server/processEmailOutbox.ts, lib/google/createCalendarEvent.ts y supabase/migrations. Entidades observadas: profiles, allowed_users, absences, absence_messages, notifications, email_outbox, google_integrations, además de tablas de políticas y bloqueos. No se consultaron datos personales de la base en producción.')
add('Integraciones y tareas automáticas', table=[['Servicio','Para qué se utiliza'],['Resend','Envía correos operativos desde no-reply@updates.lanzallamas.tv.'],['Google Calendar','Registra ausencias aprobadas en el calendario conectado.'],['Nager.Date','Proporciona feriados de Argentina para las vistas y cálculos que los usan.'],['Tarea de cumpleaños','Vercel programa la ejecución diaria a las 09:00 de Argentina.']], paragraphs=['La tarea de cumpleaños usa modo de prueba por defecto. El envío al equipo requiere habilitar el modo real.'], notes='Fuentes: lib/server/processEmailOutbox.ts, lib/google/createCalendarEvent.ts, app/api/holidays/route.ts, vercel.json y app/api/cron/birthdays/route.ts. La tarea programa 12:00 UTC, equivalentes a 09:00 en Buenos Aires. BIRTHDAY_EMAIL_MODE debe ser live para envío real. No se verificó el modo en producción.')
add('Repositorio, hosting y dirección', table=[['Recurso','Referencia','Titular / administrador'],['Repositorio','GitHub: LanzallamasX/LLL_Hub','Lanzallamas / Lanzallamas'],['Hosting','Vercel','Lanzallamas / Lanzallamas'],['Dirección configurada','https://lll-hub.vercel.app','Lanzallamas / Lanzallamas'],['Dominio de correo','updates.lanzallamas.tv','Lanzallamas / Lanzallamas']], notes='Repositorio: git remote origin = https://github.com/LanzallamasX/LLL_Hub.git. Dirección: NEXT_PUBLIC_APP_URL local. Dominio remitente: lib/server/processEmailOutbox.ts. Titularidad y administración: confirmadas por el solicitante como Lanzallamas. El subdominio vercel.app pertenece al servicio de Vercel. No se identificó un dominio propio adicional para la web ni se verificaron registrador o DNS de lanzallamas.tv.')
add('Base de datos y servicios externos', table=[['Recurso','Uso','Titular / administrador'],['Supabase','Base de datos, cuentas y archivos','Lanzallamas / Lanzallamas'],['Resend','Envío de correos','Lanzallamas / Lanzallamas'],['Google Cloud y Calendar','Conexión y calendario compartido','Lanzallamas / Lanzallamas'],['Nager.Date','API pública de feriados','Servicio externo / su proveedor']], notes='Supabase, Resend y Google: titular y administrador según confirmación del solicitante. Nager.Date es un proveedor público externo, sin evidencia de cuenta propia en el repositorio. Fuentes: package.json, lib/supabase, lib/google, lib/server y app/api/holidays. La identificación del proyecto y las personas con acceso a las consolas no se verificó en los proveedores.')
add('Entrega de accesos y continuidad', ['Las contraseñas, claves y códigos de recuperación se entregan por un medio seguro, separado de este documento.','Lanzallamas conserva la titularidad y administra los accesos de cada servicio.','La entrega operativa debe identificar al contacto interno responsable y registrar quién puede entrar a las consolas.','También conviene dejar registradas las renovaciones del dominio, facturación y recuperación de cuentas.'], notes='Responsabilidad de Lanzallamas confirmada por el solicitante. Esta diapositiva describe la entrega prevista, no certifica una transferencia de credenciales ya realizada. No se incluyen claves API, tokens OAuth, contraseñas ni archivos de entorno.')
add('Alcance y datos a completar', ['La guía describe las funcionalidades encontradas en el repositorio al 29/10/2026.','Las capturas provienen de imágenes existentes del proyecto y muestran una versión anterior. Las instrucciones se contrastaron con el código actual.','Queda completar: contacto operativo, enlaces internos de las consolas y registrador del dominio de correo.','La configuración activa, los respaldos y el envío real de cumpleaños requieren revisión en las consolas de los proveedores.'], notes='No se accedió a consolas de proveedores ni a una sesión autenticada de producción. No se verificó titularidad legal mediante facturas. La atribución a Lanzallamas proviene de la confirmación del solicitante. El repositorio no incluye carga de productos. Esta guía se centra en los flujos reales de LLL Hub.')

def emu(v):return str(round(v*9525))
def rels(items):
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="'+PR+'">'+''.join(f'<Relationship Id="{i}" Type="{R}/{t}" Target="{escape(p)}"/>' for i,t,p in items)+'</Relationships>'
def group():return '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
def txt(i,text,x,y,w,h,size=26,color=FG,bold=False):
    pars=''.join('<a:p><a:pPr marL="0" marR="0"/><a:r><a:rPr lang="es-AR" sz="'+str(round(size*75))+'" b="'+str(int(bold))+'"><a:solidFill><a:srgbClr val="'+color+'"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>'+escape(line)+'</a:t></a:r><a:endParaRPr lang="es-AR" sz="'+str(round(size*75))+'"/></a:p>' for line in text.split('\n'))
    return f'<p:sp><p:nvSpPr><p:cNvPr id="{i}" name="Texto {i}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"/><a:lstStyle/>{pars}</p:txBody></p:sp>'
def picture(i,rid,x,y,w,h):
    return f'<p:pic><p:nvPicPr><p:cNvPr id="{i}" name="Captura de referencia" descr="Captura incluida en el proyecto. Versión anterior de la interfaz."/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{emu(w)}" cy="{emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
def wrap(t,w,size):return '\n'.join(textwrap.wrap(t,width=max(12,int(w/(size*.52))),break_long_words=False,break_on_hyphens=False))
def table_xml(i,rows,x,y,width,height):
    widths=[width*.24,width*.76] if len(rows[0])==2 else [width*.22,width*.43,width*.35]
    rh=height/len(rows)
    trs=[]
    for r,row in enumerate(rows):
        cells=[]
        for c,cell in enumerate(row):
            text=wrap(cell,widths[c]-24,24 if r else 23)
            body=txt(1,text,0,0,1,1,24 if r else 23,FG if r else ACC,not r).split('<p:txBody>')[1].split('</p:txBody>')[0]
            cells.append('<a:tc><a:txBody>'+body+'</a:txBody><a:tcPr marL="114300" marR="114300" marT="114300" marB="57150"><a:solidFill><a:srgbClr val="'+('11192A' if r%2 else BG)+'"/></a:solidFill></a:tcPr></a:tc>')
        trs.append('<a:tr h="'+emu(rh)+'">'+''.join(cells)+'</a:tr>')
    return f'<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{i}" name="Tabla editable"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="{emu(x)}" y="{emu(y)}"/><a:ext cx="{emu(width)}" cy="{emu(height)}"/></p:xfrm><a:graphic><a:graphicData uri="{A}/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>'+''.join('<a:gridCol w="'+emu(w)+'"/>' for w in widths)+'</a:tblGrid>'+''.join(trs)+'</a:tbl></a:graphicData></a:graphic></p:graphicFrame>'

parts={}; contents=[]; preview=[]
def put(path,data,ctype=None):
    parts[path]=data
    if ctype:contents.append((path,ctype))
for n,s in enumerate(slides,1):
    items=[]; visual=[]; sid=2
    def text(t,x,y,w,h,size=26,color=FG,bold=False):
        global sid
        items.append(txt(sid,t,x,y,w,h,size,color,bold));sid+=1
        visual.append(dict(type='text',text=t,x=x,y=y,w=w,h=h,size=size,color=color,bold=bold))
    cover=n==1
    text(s['title'],64,130 if cover else 48,1150,100 if cover else 65,72 if cover else 43,FG,True)
    text('LANZALLAMAS',64,60 if cover else 665,900,25,17,ACC,True)
    text(f'{n:02d}',1170,665,50,25,17,MUTED)
    y=260 if cover else 155
    if s['table']:
        ht=370 if len(s['table'])<=4 or s['paragraphs'] else 430
        items.append(table_xml(sid,s['table'],64,150,1152,ht));sid+=1
        visual.append(dict(type='table',rows=s['table'],x=64,y=150,w=1152,h=ht))
        y=150+ht+20
    if s['cols']:
        for col,(head,pars) in enumerate(s['cols']):
            x=64+col*604
            text(head,x,155,540,45,30,ACC,True)
            cy=220
            for p in pars:
                wr=wrap(p,530,28);h=(wr.count('\n')+1)*36+14
                text(wr,x,cy,530,h,28);cy+=h+25
    elif s['image']:
        if n==6:
            for p in s['paragraphs']:
                wr=wrap(p,430,27);h=(wr.count('\n')+1)*35+10;text(wr,64,y,430,h,27);y+=h+22
            x,iy,mw,mh=530,150,686,470
        else:
            for p in s['paragraphs']:
                wr=wrap(p,410,26);h=(wr.count('\n')+1)*34+8;text(wr,64,y,410,h,26);y+=h+20
            x,iy,mw,mh=510,160,706,440
        img=(ROOT/'public/images'/s['image']).read_bytes()
        iw,ih=struct.unpack('>II',img[16:24]);scale=min(mw/iw,mh/ih);w,h=iw*scale,ih*scale
        iy+=(mh-h)/2
        items.append(picture(sid,'rId3',x,iy,w,h));sid+=1
        visual.append(dict(type='image',image=s['image'],x=x,y=iy,w=w,h=h))
        text(wrap(s['caption'],mw,17),x,610,mw,45,17,MUTED)
        put(f'ppt/media/image{n}.png',img)
    else:
        for p in s['paragraphs']:
            size=34 if cover else (25 if s['table'] else 29)
            wr=wrap(p,1130,size);h=(wr.count('\n')+1)*size*1.3+10
            text(wr,64,y,1130,h,size,MUTED if cover else FG);y+=h+(20 if cover else 24)
    xml=f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{R}"><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="{BG}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>{group()}'+''.join(items)+'</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
    put(f'ppt/slides/slide{n}.xml',xml,'application/vnd.openxmlformats-officedocument.presentationml.slide+xml')
    rs=[('rId1','slideLayout','../slideLayouts/slideLayout1.xml'),('rId2','notesSlide',f'../notesSlides/notesSlide{n}.xml')]
    if s['image']:rs.append(('rId3','image',f'../media/image{n}.png'))
    put(f'ppt/slides/_rels/slide{n}.xml.rels',rels(rs))
    note=txt(2,s['notes'],64,64,1152,580,18)
    put(f'ppt/notesSlides/notesSlide{n}.xml',f'<p:notes xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{R}"><p:cSld><p:spTree>{group()}{note}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>','application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml')
    put(f'ppt/notesSlides/_rels/notesSlide{n}.xml.rels',rels([('rId1','notesMaster','../notesMasters/notesMaster1.xml'),('rId2','slide',f'../slides/slide{n}.xml')]))
    preview.append(visual)

put('ppt/presentation.xml',f'<p:presentation xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{R}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>'+''.join(f'<p:sldId id="{255+n}" r:id="rId{n+2}"/>' for n in range(1,len(slides)+1))+'</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="screen16x9"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>','application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml')
put('ppt/_rels/presentation.xml.rels',rels([('rId1','slideMaster','slideMasters/slideMaster1.xml'),('rId2','notesMaster','notesMasters/notesMaster1.xml')]+[(f'rId{n+2}','slide',f'slides/slide{n}.xml') for n in range(1,len(slides)+1)]))
clr='<p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/>'
put('ppt/slideMasters/slideMaster1.xml',f'<p:sldMaster xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{R}"><p:cSld><p:spTree>{group()}</p:spTree></p:cSld>{clr}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>','application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml')
put('ppt/slideMasters/_rels/slideMaster1.xml.rels',rels([('rId1','slideLayout','../slideLayouts/slideLayout1.xml'),('rId2','theme','../theme/theme1.xml')]))
put('ppt/slideLayouts/slideLayout1.xml',f'<p:sldLayout xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{R}" type="blank" preserve="1"><p:cSld name="En blanco"><p:spTree>{group()}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>','application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml')
put('ppt/slideLayouts/_rels/slideLayout1.xml.rels',rels([('rId1','slideMaster','../slideMasters/slideMaster1.xml')]))
put('ppt/notesMasters/notesMaster1.xml',f'<p:notesMaster xmlns:p="{P}" xmlns:a="{A}" xmlns:r="{R}"><p:cSld><p:spTree>{group()}</p:spTree></p:cSld>{clr}<p:notesStyle/></p:notesMaster>','application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml')
put('ppt/notesMasters/_rels/notesMaster1.xml.rels',rels([('rId1','theme','../theme/theme1.xml')]))
colors=''.join(f'<a:{k}><a:srgbClr val="{v}"/></a:{k}>' for k,v in [('dk1',BG),('lt1',FG),('dk2','11192A'),('lt2',MUTED),('accent1',ACC),('accent2','20C997'),('accent3','32B8E7'),('accent4','B79BFF'),('accent5','F7C948'),('accent6','F57CA8'),('hlink','32B8E7'),('folHlink','B79BFF')])
put('ppt/theme/theme1.xml',f'<a:theme xmlns:a="{A}" name="LLL Hub"><a:themeElements><a:clrScheme name="LLL">{colors}</a:clrScheme><a:fontScheme name="Arial"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="LLL"><a:fillStyleLst>'+('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'*3)+'</a:fillStyleLst><a:lnStyleLst>'+('<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>'*3)+'</a:lnStyleLst><a:effectStyleLst>'+('<a:effectStyle><a:effectLst/></a:effectStyle>'*3)+'</a:effectStyleLst><a:bgFillStyleLst>'+('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'*3)+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>','application/vnd.openxmlformats-officedocument.theme+xml')
put('_rels/.rels',rels([('rId1','officeDocument','ppt/presentation.xml')]))
ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+''.join(f'<Override PartName="/{p}" ContentType="{c}"/>' for p,c in contents)+'</Types>'
put('[Content_Types].xml',ct)
with ZipFile(OUT,'w',ZIP_DEFLATED) as z:
    for p,d in parts.items():z.writestr(p,d)
(BUILD/'preview.json').write_text(json.dumps(preview,ensure_ascii=False),encoding='utf8')
(BUILD/'contenido.json').write_text(json.dumps(slides,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(dict(output=str(OUT),slides=len(slides),bytes=OUT.stat().st_size)))
