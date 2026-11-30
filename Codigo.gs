/**
 * ============================================================================
 *  ACREDITA SUR — Control de documentos para contratistas de la salmonicultura
 * ============================================================================
 *  Base de datos ........ Google Sheets (esta planilla)
 *  Archivos ............. Google Drive (carpeta "Acredita Montt - Documentos")
 *  Avisos ............... WhatsApp (TextMeBot, CallMeBot o API oficial de Meta)
 *  Versión .............. 1.0 — noviembre 2026
 *
 *  NO necesitas modificar este archivo. Todo se configura desde la hoja
 *  "Config" o desde la pestaña "Configuración" del panel web.
 * ============================================================================
 */

const ZONA_HORARIA = 'America/Santiago';
const VERSION_SISTEMA = '1.0';
const LIMITE_ZIP_BYTES = 45 * 1024 * 1024; // Google permite archivos ZIP de hasta ~50 MB

// ---------------------------------------------------------------------------
//  ESTRUCTURA DE LA BASE DE DATOS (hojas y columnas)
// ---------------------------------------------------------------------------
const ESQUEMAS = {
  Trabajadores: { prefijo: 'TR', digitos: 4, campos: [
    ['id', 'ID'], ['rut', 'RUT'], ['nombre', 'Nombre completo'], ['cargo', 'Cargo'],
    ['empresaId', 'Empresa ID'], ['whatsapp', 'WhatsApp'], ['apikey', 'ApiKey CallMeBot'],
    ['email', 'Email'], ['activo', 'Activo (SI/NO)'], ['carpetaId', 'Carpeta Drive ID'],
    ['fechaRegistro', 'Fecha registro']] },
  Documentos: { prefijo: 'D', digitos: 6, campos: [
    ['id', 'ID'], ['ambito', 'Ámbito'], ['titularId', 'Titular ID'], ['titular', 'Titular'],
    ['empresaId', 'Empresa ID'], ['tipoId', 'Tipo ID'], ['tipo', 'Tipo de documento'],
    ['fechaEmision', 'Fecha emisión'], ['fechaVencimiento', 'Fecha vencimiento'],
    ['diasRestantes', 'Días restantes'], ['estado', 'Estado'], ['archivoId', 'Archivo ID'],
    ['archivoUrl', 'Archivo (link)'], ['observacion', 'Observación'], ['fechaCarga', 'Fecha carga'],
    ['vigente', 'Vigente (SI/NO)']] },
  Empresas: { prefijo: 'E', digitos: 3, campos: [
    ['id', 'ID'], ['nombre', 'Nombre'], ['rut', 'RUT'], ['encargado', 'Encargado'],
    ['whatsapp', 'WhatsApp encargado'], ['apikey', 'ApiKey CallMeBot'], ['email', 'Email'],
    ['activa', 'Activa (SI/NO)']] },
  TiposDocumento: { prefijo: 'T', digitos: 2, campos: [
    ['id', 'ID'], ['nombre', 'Nombre del documento'], ['categoria', 'Categoría'],
    ['ambito', 'Ámbito (TRABAJADOR/EMPRESA)'], ['vigenciaMeses', 'Vigencia sugerida (meses)'],
    ['diasAviso', 'Días de aviso propios (opcional)'], ['activo', 'Activo (SI/NO)']] },
  Mandantes: { prefijo: 'M', digitos: 2, campos: [
    ['id', 'ID'], ['nombre', 'Nombre mandante'],
    ['exigidos', 'Documentos exigidos (IDs o nombres, separados por coma)'],
    ['contacto', 'Contacto'], ['email', 'Email'], ['activo', 'Activo (SI/NO)']] },
  Alertas: { prefijo: 'A', digitos: 6, campos: [
    ['fecha', 'Fecha envío'], ['clave', 'Clave'], ['documentoId', 'Documento ID'], ['titular', 'Titular'],
    ['tipo', 'Documento'], ['vence', 'Vence'], ['dias', 'Días restantes'], ['aviso', 'Aviso'],
    ['destinatario', 'Destinatario'], ['telefono', 'Teléfono'], ['canal', 'Canal'], ['resultado', 'Resultado']] },
  Envios: { prefijo: 'X', digitos: 4, campos: [
    ['fecha', 'Fecha'], ['mandante', 'Mandante'], ['empresa', 'Empresa'], ['trabajadores', 'Trabajadores'],
    ['incluidos', 'Documentos incluidos'], ['faltantes', 'Faltantes'], ['carpetaUrl', 'Carpeta (link)'],
    ['zipUrl', 'ZIP (link)'], ['resumenUrl', 'Resumen PDF (link)']] }
};

const CONFIG_DEFECTO = [
  ['NOMBRE_SISTEMA', 'Acredita Montt', 'Nombre que aparece en el panel y en los mensajes.'],
  ['DIAS_AVISO', '30,7', 'Días antes del vencimiento en que se avisa. Separa con comas. Ej: 30,7 o 45,15,3'],
  ['AVISAR_VENCIDOS', 'SI', 'SI = también avisa una vez cuando el documento ya venció.'],
  ['HORA_AVISO', '8', 'Hora del día (0 a 23) en que se revisan los vencimientos y salen los avisos.'],
  ['PROVEEDOR_WHATSAPP', 'TEXTMEBOT', 'TEXTMEBOT (desde tu propio WhatsApp), CALLMEBOT (gratis, solo a ti), META (API oficial) o NINGUNO.'],
  ['TEXTMEBOT_APIKEY', '', 'Solo TEXTMEBOT: tu ApiKey. Escríbela desde el panel: se guarda oculta.'],
  ['CODIGO_PAIS', '56', 'Código de país para los teléfonos (Chile = 56).'],
  ['ADMIN_NOMBRE', '', 'Nombre de quien administra el sistema.'],
  ['ADMIN_WHATSAPP', '', 'WhatsApp del administrador. Recibe TODOS los avisos. Ej: +56912345678'],
  ['ADMIN_CALLMEBOT_APIKEY', '', 'ApiKey de CallMeBot del administrador (solo si usas CALLMEBOT).'],
  ['AVISAR_ENCARGADO_EMPRESA', 'SI', 'SI = avisa también al encargado de cada empresa contratista.'],
  ['AVISAR_TRABAJADOR', 'NO', 'SI = avisa también al propio trabajador.'],
  ['META_PHONE_NUMBER_ID', '', 'Solo META: identificador del número (Phone number ID).'],
  ['META_TOKEN', '', 'Solo META: token de acceso. Escríbelo desde el panel: se guarda oculto.'],
  ['META_PLANTILLA', 'aviso_vencimiento', 'Solo META: nombre de la plantilla aprobada por Meta.'],
  ['META_IDIOMA', 'es', 'Solo META: idioma de la plantilla (es, es_MX, es_AR...).'],
  ['META_VERSION_API', 'v26.0', 'Solo META: versión de la API de Meta.'],
  ['EMAIL_RESUMEN', '', 'Correo que recibe un resumen cuando salen avisos nuevos (opcional).'],
  ['CARPETA_RAIZ_ID', '', 'Se llena sola al instalar. No modificar.']
];
const SECRETOS = ['META_TOKEN', 'TEXTMEBOT_APIKEY'];

const TIPOS_INICIALES = [
  // [Nombre, Categoría, Ámbito, Vigencia sugerida en meses]
  ['Cédula de identidad', 'Identificación', 'TRABAJADOR', ''],
  ['Contrato de trabajo', 'Laboral', 'TRABAJADOR', ''],
  ['Anexo de contrato', 'Laboral', 'TRABAJADOR', ''],
  ['Examen preocupacional / ocupacional', 'Salud', 'TRABAJADOR', 12],
  ['Certificado de antecedentes', 'Identificación', 'TRABAJADOR', 1],
  ['Información de riesgos laborales (IRL / ODI)', 'Seguridad', 'TRABAJADOR', 12],
  ['Registro de entrega de EPP', 'Seguridad', 'TRABAJADOR', 12],
  ['Inducción del mandante', 'Seguridad', 'TRABAJADOR', 12],
  ['Curso de primeros auxilios', 'Cursos', 'TRABAJADOR', 24],
  ['Curso de supervivencia en el mar (OMI)', 'Cursos', 'TRABAJADOR', 60],
  ['Curso de uso de extintores', 'Cursos', 'TRABAJADOR', 24],
  ['Matrícula / libreta de embarco (DIRECTEMAR)', 'Licencias', 'TRABAJADOR', ''],
  ['Matrícula de buzo (DIRECTEMAR)', 'Licencias', 'TRABAJADOR', ''],
  ['Licencia de conducir', 'Licencias', 'TRABAJADOR', ''],
  ['Certificado de afiliación AFP y salud', 'Laboral', 'TRABAJADOR', ''],
  ['Certificado F30 (antecedentes laborales y previsionales)', 'Empresa', 'EMPRESA', 1],
  ['Certificado F30-1 (cumplimiento de obligaciones laborales)', 'Empresa', 'EMPRESA', 1],
  ['Certificado de adhesión a mutualidad', 'Empresa', 'EMPRESA', 12],
  ['Reglamento interno de orden, higiene y seguridad', 'Empresa', 'EMPRESA', ''],
  ['Póliza de seguro', 'Empresa', 'EMPRESA', 12]
];

// ===========================================================================
//  MENÚ DE LA PLANILLA
// ===========================================================================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🐟 Acredita Montt')
    .addItem('1) Instalar / reparar sistema', 'instalarSistema')
    .addSeparator()
    .addItem('Abrir panel web', 'mostrarEnlacePanel')
    .addItem('Revisar vencimientos y avisar AHORA', 'menuRevisarAhora')
    .addItem('Enviar WhatsApp de prueba al administrador', 'menuProbarWhatsApp')
    .addItem('Reactivar aviso diario automático', 'menuActivarAviso')
    .addSeparator()
    .addItem('Abrir carpeta de documentos en Drive', 'mostrarEnlaceCarpeta')
    .addToUi();
}

function instalarSistema() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SS_ID', ss.getId());
  ss.setSpreadsheetTimeZone(ZONA_HORARIA);

  // Hoja de configuración
  let cfg = ss.getSheetByName('Config');
  if (!cfg) {
    cfg = ss.insertSheet('Config');
    cfg.getRange(1, 1, 1, 3).setValues([['Clave', 'Valor', 'Descripción']]);
  }
  cfg.getRange('B:B').setNumberFormat('@'); // texto: evita que "30,7" se convierta en decimal
  const existentes = cfg.getDataRange().getValues().map(r => String(r[0]).trim());
  CONFIG_DEFECTO.forEach(d => { if (existentes.indexOf(d[0]) < 0) cfg.appendRow(d); });
  formatearEncabezado_(cfg, 3);
  cfg.setColumnWidth(1, 230); cfg.setColumnWidth(2, 260); cfg.setColumnWidth(3, 560);

  // Hojas de datos
  Object.keys(ESQUEMAS).forEach(nombre => {
    let sh = ss.getSheetByName(nombre);
    if (!sh) sh = ss.insertSheet(nombre);
    const titulos = ESQUEMAS[nombre].campos.map(c => c[1]);
    const ultima = Math.max(sh.getLastColumn(), 1);
    const actuales = sh.getRange(1, 1, 1, ultima).getValues()[0].map(h => String(h).trim());
    if (actuales.every(h => h === '')) {
      sh.getRange(1, 1, 1, titulos.length).setValues([titulos]);
    } else {
      titulos.forEach(t => { if (actuales.indexOf(t) < 0) sh.getRange(1, sh.getLastColumn() + 1).setValue(t); });
    }
    formatearEncabezado_(sh, sh.getLastColumn());
  });

  // Formatos de fecha y colores de estado
  formatoColumna_('Documentos', 'fechaEmision', 'dd-mm-yyyy');
  formatoColumna_('Documentos', 'fechaVencimiento', 'dd-mm-yyyy');
  formatoColumna_('Documentos', 'fechaCarga', 'dd-mm-yyyy hh:mm');
  formatoColumna_('Trabajadores', 'fechaRegistro', 'dd-mm-yyyy');
  formatoColumna_('Alertas', 'fecha', 'dd-mm-yyyy hh:mm');
  formatoColumna_('Envios', 'fecha', 'dd-mm-yyyy hh:mm');
  coloresEstado_();
  validacionesSiNo_();
  [['Trabajadores', 'whatsapp'], ['Trabajadores', 'rut'], ['Empresas', 'whatsapp'], ['Empresas', 'rut'],
    ['TiposDocumento', 'diasAviso'], ['Mandantes', 'exigidos']].forEach(x => formatoColumna_(x[0], x[1], '@'));

  // Datos de ejemplo (solo si las hojas están vacías)
  const shTipos = ss.getSheetByName('TiposDocumento');
  if (shTipos.getLastRow() < 2) {
    const filas = TIPOS_INICIALES.map((t, i) => ['T' + String(i + 1).padStart(2, '0'), t[0], t[1], t[2], t[3], '', 'SI']);
    shTipos.getRange(2, 1, filas.length, 7).setValues(filas);
  }
  const shEmp = ss.getSheetByName('Empresas');
  if (shEmp.getLastRow() < 2) shEmp.appendRow(['E001', 'Mi Empresa Contratista SpA', '', '', '', '', '', 'SI']);
  const shMan = ss.getSheetByName('Mandantes');
  if (shMan.getLastRow() < 2) {
    shMan.appendRow(['M01', 'Mandante ejemplo (centro de cultivo)',
      'T01,T02,T04,T05,T06,T07,T08,T09,T10,T16,T17,T18', '', '', 'SI']);
  }

  // Ordenar hojas y borrar la hoja vacía que trae la planilla nueva
  ['Trabajadores', 'Documentos', 'Empresas', 'TiposDocumento', 'Mandantes', 'Alertas', 'Envios', 'Config']
    .forEach((n, i) => { const sh = ss.getSheetByName(n); ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); });
  ['Hoja 1', 'Hoja1', 'Sheet1'].forEach(n => {
    const sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
  ss.setActiveSheet(ss.getSheetByName('Trabajadores'));

  // Carpeta en Drive y aviso diario
  migrarNombre_();
  const raiz = carpetaRaiz_();
  ['Trabajadores', 'Empresas', 'Envíos a mandantes'].forEach(n => subcarpeta_(raiz, n));
  const hora = activarAvisoDiario_();

  ui.alert('✅ Acredita Montt quedó instalado',
    'Se crearon las hojas, la carpeta "' + raiz.getName() + '" en tu Google Drive y el aviso diario a las ' +
    hora + ':00 hrs.\n\nSiguiente paso: publica el panel web (Implementar → Nueva implementación → Aplicación web). ' +
    'El manual explica cómo hacerlo.', ui.ButtonSet.OK);
}

function mostrarEnlacePanel() {
  const url = ScriptApp.getService().getUrl();
  const ui = SpreadsheetApp.getUi();
  if (!url) {
    ui.alert('Panel web aún no publicado',
      'Ve a Extensiones → Apps Script → Implementar → Nueva implementación → Aplicación web.', ui.ButtonSet.OK);
    return;
  }
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial;padding:8px"><p>Abre el panel aquí:</p>' +
    '<p><a href="' + url + '" target="_blank" style="font-size:16px">👉 Abrir panel Acredita Montt</a></p>' +
    '<p style="color:#666;font-size:12px">Guárdalo en favoritos del navegador o del celular.</p></div>')
    .setWidth(380).setHeight(160);
  ui.showModalDialog(html, 'Panel web');
}

function mostrarEnlaceCarpeta() {
  const url = carpetaRaiz_().getUrl();
  const html = HtmlService.createHtmlOutput('<div style="font-family:Arial;padding:8px"><a href="' + url +
    '" target="_blank" style="font-size:16px">📁 Abrir carpeta de documentos</a></div>').setWidth(340).setHeight(90);
  SpreadsheetApp.getUi().showModalDialog(html, 'Google Drive');
}

function menuRevisarAhora() {
  SpreadsheetApp.getUi().alert(revisarVencimientos());
}

function menuProbarWhatsApp() {
  const cfg = leerConfig_();
  const r = probarWhatsApp({ telefono: cfg.ADMIN_WHATSAPP, apikey: cfg.ADMIN_CALLMEBOT_APIKEY });
  SpreadsheetApp.getUi().alert(r);
}

function menuActivarAviso() {
  const h = activarAvisoDiario_();
  SpreadsheetApp.getUi().alert('Aviso diario activo todos los días a las ' + h + ':00 hrs (hora de Chile).');
}

// ===========================================================================
//  PANEL WEB
// ===========================================================================
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Acredita Montt — Control de documentos')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // Permite mostrar el panel dentro de tu sitio en Hostinger (portal.html)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Entrega todos los datos que necesita el panel. */
function datosIniciales() {
  asegurarIds_();
  migrarNombre_();
  const cfg = leerConfig_();
  const empresas = leer_('Empresas').map(limpiarRegistro_);
  const trabajadores = leer_('Trabajadores').map(limpiarRegistro_);
  const tipos = leer_('TiposDocumento').map(limpiarRegistro_);
  const mandantes = leer_('Mandantes').map(limpiarRegistro_);
  const mapTipos = indexar_(tipos), mapTrab = indexar_(trabajadores), mapEmp = indexar_(empresas);

  const documentos = leer_('Documentos').filter(d => esSi_(d.vigente)).map(d => {
    const o = limpiarRegistro_(d);
    const umb = umbralesTipo_(mapTipos[o.tipoId], cfg);
    const st = estadoDoc_(o.fechaVencimiento, umb);
    o.diasRestantes = st.dias; o.estado = st.estado; o.umbralMin = umb[umb.length - 1];
    if (o.ambito === 'TRABAJADOR' && mapTrab[o.titularId]) {
      const t = mapTrab[o.titularId];
      o.titular = t.nombre + ' (' + t.rut + ')';
      o.empresaId = t.empresaId;
    } else if (o.ambito === 'EMPRESA' && mapEmp[o.titularId]) {
      o.titular = mapEmp[o.titularId].nombre;
    }
    o.empresaNombre = mapEmp[o.empresaId] ? mapEmp[o.empresaId].nombre : '';
    return o;
  });

  const alertas = leer_('Alertas').slice(-40).reverse().map(limpiarRegistroHora_);
  const envios = leer_('Envios').slice(-20).reverse().map(limpiarRegistroHora_);

  const publica = {};
  Object.keys(cfg).forEach(k => {
    publica[k] = SECRETOS.indexOf(k) >= 0 ? (cfg[k] ? '•••••• (guardado)' : '') : cfg[k];
  });

  return {
    version: VERSION_SISTEMA, hoy: hoyTexto_(), config: publica, whatsapp: estadoWhatsApp_(cfg),
    empresas, trabajadores, tipos, mandantes, documentos, alertas, envios,
    urlPlanilla: ss_().getUrl(), urlCarpeta: carpetaRaiz_().getUrl()
  };
}

/** Crea o actualiza una empresa, trabajador, tipo de documento o mandante. */
function guardarEntidad(entidad, datos) {
  const hojas = { empresa: 'Empresas', trabajador: 'Trabajadores', tipo: 'TiposDocumento', mandante: 'Mandantes' };
  const nombreHoja = hojas[entidad];
  if (!nombreHoja) throw new Error('Tipo de registro no válido.');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const editables = ESQUEMAS[nombreHoja].campos.map(c => c[0]).filter(k => ['carpetaId', 'fechaRegistro'].indexOf(k) < 0);
    const obj = {};
    editables.forEach(k => { if (datos[k] !== undefined && datos[k] !== null) obj[k] = String(datos[k]).trim(); });
    if (!obj.nombre) throw new Error('El nombre es obligatorio.');
    if (entidad === 'trabajador') {
      if (!obj.rut) throw new Error('El RUT es obligatorio.');
      obj.rut = obj.rut.toUpperCase().replace(/\s/g, '');
    }
    if (entidad === 'tipo') {
      obj.ambito = String(obj.ambito || 'TRABAJADOR').toUpperCase();
      if (['TRABAJADOR', 'EMPRESA'].indexOf(obj.ambito) < 0) throw new Error('El ámbito debe ser TRABAJADOR o EMPRESA.');
      if (obj.diasAviso) obj.diasAviso = parseDias_(obj.diasAviso).join(',');
    }
    const registros = leer_(nombreHoja);
    if (entidad === 'trabajador') {
      const dup = registros.find(r => String(r.rut).toUpperCase().replace(/\s/g, '') === obj.rut && String(r.id) !== String(obj.id || ''));
      if (dup) throw new Error('Ya existe un trabajador con el RUT ' + obj.rut + ' (' + dup.nombre + ').');
    }
    if (obj.id) {
      const r = registros.find(x => String(x.id) === obj.id);
      if (!r) throw new Error('No se encontró el registro ' + obj.id + '.');
      const id = obj.id; delete obj.id;
      actualizar_(nombreHoja, r._fila, obj);
      if (entidad === 'trabajador' && r.carpetaId) {
        try { DriveApp.getFolderById(r.carpetaId).setName(limpiarNombre_(obj.rut + ' - ' + obj.nombre)); } catch (e) { }
      }
      obj.id = id;
    } else {
      obj.id = nuevoId_(nombreHoja, registros);
      ['activo', 'activa'].forEach(k => { if (editables.indexOf(k) >= 0 && !obj[k]) obj[k] = 'SI'; });
      if (entidad === 'trabajador') obj.fechaRegistro = new Date();
      agregar_(nombreHoja, obj);
      if (entidad === 'trabajador') carpetaTitular_('TRABAJADOR', obj.id);
    }
  } finally { lock.releaseLock(); }
  return datosIniciales();
}

/** Sube un documento a Drive y lo registra. Reemplaza el anterior del mismo tipo. */
function subirDocumento(p) {
  if (!p || !p.tipoId || !p.titularId) throw new Error('Faltan datos: tipo de documento y titular.');
  if (!p.archivo || !p.archivo.base64) throw new Error('Debes adjuntar el archivo del documento.');
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const cfg = leerConfig_();
    const tipo = leer_('TiposDocumento').find(t => String(t.id) === String(p.tipoId));
    if (!tipo) throw new Error('Tipo de documento no encontrado.');
    const ambito = String(tipo.ambito).toUpperCase() === 'EMPRESA' ? 'EMPRESA' : 'TRABAJADOR';

    let titularNombre, empresaId, nombreCorto;
    if (ambito === 'TRABAJADOR') {
      const t = leer_('Trabajadores').find(x => String(x.id) === String(p.titularId));
      if (!t) throw new Error('Trabajador no encontrado.');
      titularNombre = t.nombre + ' (' + t.rut + ')'; empresaId = t.empresaId; nombreCorto = t.rut;
    } else {
      const e = leer_('Empresas').find(x => String(x.id) === String(p.titularId));
      if (!e) throw new Error('Empresa no encontrada.');
      titularNombre = e.nombre; empresaId = e.id; nombreCorto = e.nombre;
    }

    const fv = aTextoFecha_(p.fechaVencimiento), fe = aTextoFecha_(p.fechaEmision);
    const carpeta = carpetaTitular_(ambito, p.titularId);
    const ext = extension_(p.archivo.nombre);
    const nombreArchivo = limpiarNombre_(tipo.nombre + ' - ' + nombreCorto + ' - ' + (fv ? 'vence ' + fechaCL_(fv) : 'sin vencimiento')) + ext;
    const blob = Utilities.newBlob(Utilities.base64Decode(p.archivo.base64),
      p.archivo.mimeType || 'application/octet-stream', nombreArchivo);
    const archivo = carpeta.createFile(blob);

    // El documento anterior del mismo tipo pasa al historial
    leer_('Documentos').filter(d => esSi_(d.vigente) && d.ambito === ambito &&
      String(d.titularId) === String(p.titularId) && String(d.tipoId) === String(p.tipoId))
      .forEach(d => {
        actualizar_('Documentos', d._fila, { vigente: 'NO', estado: 'REEMPLAZADO' });
        try { DriveApp.getFileById(d.archivoId).moveTo(subcarpeta_(carpeta, 'Historial')); } catch (e) { }
      });

    const st = estadoDoc_(fv, umbralesTipo_(tipo, cfg));
    agregar_('Documentos', {
      id: nuevoId_('Documentos', leer_('Documentos')), ambito: ambito, titularId: p.titularId,
      titular: titularNombre, empresaId: empresaId, tipoId: tipo.id, tipo: tipo.nombre,
      fechaEmision: aFecha_(fe), fechaVencimiento: aFecha_(fv), diasRestantes: st.dias, estado: st.estado,
      archivoId: archivo.getId(), archivoUrl: archivo.getUrl(), observacion: p.observacion || '',
      fechaCarga: new Date(), vigente: 'SI'
    });
  } finally { lock.releaseLock(); }
  return datosIniciales();
}

/** Elimina un documento (el archivo va a la papelera de Drive por 30 días). */
function eliminarDocumento(id) {
  const d = leer_('Documentos').find(x => String(x.id) === String(id));
  if (!d) throw new Error('Documento no encontrado.');
  actualizar_('Documentos', d._fila, { vigente: 'ELIMINADO', estado: 'ELIMINADO' });
  try { DriveApp.getFileById(d.archivoId).setTrashed(true); } catch (e) { }
  return datosIniciales();
}

/** Todos los documentos (incluido el historial) de un trabajador o empresa. */
function historialTitular(ambito, titularId) {
  return leer_('Documentos')
    .filter(d => d.ambito === ambito && String(d.titularId) === String(titularId) && d.vigente !== 'ELIMINADO')
    .map(limpiarRegistro_)
    .sort((a, b) => String(b.fechaCarga).localeCompare(String(a.fechaCarga)));
}

function guardarConfiguracion(datos) {
  const sh = hoja_('Config');
  const valores = sh.getDataRange().getValues();
  const props = PropertiesService.getScriptProperties();
  let cambioHora = false;
  Object.keys(datos || {}).forEach(k => {
    const def = CONFIG_DEFECTO.find(d => d[0] === k);
    if (!def || k === 'CARPETA_RAIZ_ID') return;
    let valor = datos[k] === undefined || datos[k] === null ? '' : String(datos[k]).trim();
    if (SECRETOS.indexOf(k) >= 0) {
      if (valor === '' || valor.indexOf('•') === 0) return; // sin cambios
      props.setProperty(k, valor);
      valor = '•••••• (guardado oculto)';
    }
    if (k === 'DIAS_AVISO') {
      const d = parseDias_(valor);
      if (!d.length) throw new Error('Los días de aviso no son válidos. Ejemplo correcto: 30,7');
      valor = d.join(',');
    }
    if (k === 'HORA_AVISO') {
      const h = parseInt(valor, 10);
      if (isNaN(h) || h < 0 || h > 23) throw new Error('La hora de aviso debe ser un número entre 0 y 23.');
      valor = String(h);
    }
    const i = valores.findIndex(r => String(r[0]).trim() === k);
    if (i < 0) { sh.appendRow([k, valor, def[2]]); valores.push([k, valor, def[2]]); }
    else {
      if (k === 'HORA_AVISO' && String(valores[i][1]) !== valor) cambioHora = true;
      sh.getRange(i + 1, 2).setValue(valor);
    }
  });
  if (cambioHora) activarAvisoDiario_();
  return datosIniciales();
}

// ===========================================================================
//  AVISOS DE VENCIMIENTO (se ejecuta solo, una vez al día)
// ===========================================================================
function revisarVencimientos() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return 'Ya hay una revisión en curso. Intenta en un minuto.';
  try {
    asegurarIds_();
    const cfg = leerConfig_();
    const mapTipos = indexar_(leer_('TiposDocumento'));
    const mapTrab = indexar_(leer_('Trabajadores'));
    const mapEmp = indexar_(leer_('Empresas'));
    const docs = leer_('Documentos');
    const yaEnviados = {};
    leer_('Alertas').forEach(a => { if (String(a.resultado).indexOf('OK') === 0) yaEnviados[String(a.clave)] = true; });

    const sh = hoja_('Documentos');
    const col = indicesColumnas_('Documentos');
    const n = sh.getLastRow() - 1;
    const colDias = n > 0 && col.diasRestantes ? sh.getRange(2, col.diasRestantes, n, 1).getValues() : null;
    const colEstado = n > 0 && col.estado ? sh.getRange(2, col.estado, n, 1).getValues() : null;

    const grupos = {}; // teléfono → { nombre, apikey, items[] }
    let revisados = 0;

    docs.forEach(d => {
      if (!esSi_(d.vigente)) return;
      revisados++;
      const fv = aTextoFecha_(d.fechaVencimiento);
      const umb = umbralesTipo_(mapTipos[d.tipoId], cfg);
      const st = estadoDoc_(fv, umb);
      if (colDias) colDias[d._fila - 2][0] = st.dias;
      if (colEstado) colEstado[d._fila - 2][0] = st.estado;
      if (!fv) return;

      // Trabajadores o empresas inactivas no generan avisos
      const trab = d.ambito === 'TRABAJADOR' ? mapTrab[d.titularId] : null;
      if (d.ambito === 'TRABAJADOR' && (!trab || !esSi_(trab.activo))) return;
      const empId = trab ? trab.empresaId : d.titularId;
      const emp = mapEmp[empId];
      if (emp && !esSi_(emp.activa)) return;

      let etapa = null;
      if (st.dias < 0) { if (esSi_(cfg.AVISAR_VENCIDOS)) etapa = 'VENCIDO'; }
      else {
        const cruzados = umb.filter(t => st.dias <= t);
        if (cruzados.length) etapa = Math.min.apply(null, cruzados) + ' DÍAS';
      }
      if (!etapa) return;

      const titular = trab ? trab.nombre + ' (' + trab.rut + ')' : (emp ? emp.nombre : d.titular);
      destinatarios_(d, trab, emp, cfg).forEach(dest => {
        const clave = [d.id, etapa, dest.tel].join('|');
        if (yaEnviados[clave]) return;
        if (!grupos[dest.tel]) grupos[dest.tel] = { nombre: dest.nombre, apikey: dest.apikey, items: [] };
        if (!grupos[dest.tel].apikey && dest.apikey) grupos[dest.tel].apikey = dest.apikey;
        grupos[dest.tel].items.push({
          id: d.id, clave: clave, tipo: d.tipo, titular: titular, empresa: emp ? emp.nombre : '',
          fv: fv, dias: st.dias, etapa: etapa, umbralMin: umb[umb.length - 1]
        });
      });
    });

    if (colDias) sh.getRange(2, col.diasRestantes, n, 1).setValues(colDias);
    if (colEstado) sh.getRange(2, col.estado, n, 1).setValues(colEstado);

    // Si el servicio de WhatsApp aún no está configurado, los avisos quedan
    // pendientes (no se anotan como error) y salen apenas se configure.
    limpiarErroresConfiguracion_();
    const estadoWa = estadoWhatsApp_(cfg);
    if (!estadoWa.ok) {
      const pendientes = Object.keys(grupos).reduce((n, t) => n + grupos[t].items.length, 0);
      return 'Revisión lista: ' + revisados + ' documentos revisados. ' + pendientes +
        ' avisos quedan pendientes porque WhatsApp no está configurado (' + estadoWa.motivo + ').';
    }

    // Envío agrupado: un mensaje por persona con todos sus documentos
    const registros = [];
    let ok = 0, errores = 0;
    Object.keys(grupos).forEach(tel => {
      const g = grupos[tel];
      g.items.sort((a, b) => a.dias - b.dias);
      for (let i = 0; i < g.items.length; i += 8) {
        const lote = g.items.slice(i, i + 8);
        const res = enviarWhatsApp_(tel, g.nombre, g.apikey, mensajeAviso_(g.nombre, lote, cfg),
          [g.nombre, resumenMeta_(lote)], cfg);
        res.ok ? ok++ : errores++;
        lote.forEach(it => registros.push({
          fecha: new Date(), clave: it.clave, documentoId: it.id, titular: it.titular, tipo: it.tipo,
          vence: fechaCL_(it.fv), dias: it.dias, aviso: it.etapa, destinatario: g.nombre, telefono: '+' + tel,
          canal: res.canal, resultado: (res.ok ? 'OK ' : 'ERROR ') + res.detalle
        }));
      }
    });
    agregarVarios_('Alertas', registros);

    if (cfg.EMAIL_RESUMEN && registros.length) enviarCorreoResumen_(cfg, registros);

    return 'Revisión lista: ' + revisados + ' documentos revisados, ' + ok + ' mensajes enviados' +
      (errores ? ', ' + errores + ' con error (revisa la hoja Alertas).' : '.');
  } finally { lock.releaseLock(); }
}

function destinatarios_(d, trab, emp, cfg) {
  const lista = [];
  const agregar = (tel, nombre, apikey) => {
    const n = normalizarTelefono_(tel, cfg.CODIGO_PAIS);
    if (n && !lista.some(x => x.tel === n)) lista.push({ tel: n, nombre: nombre, apikey: String(apikey || '').trim() });
  };
  if (cfg.ADMIN_WHATSAPP) agregar(cfg.ADMIN_WHATSAPP, cfg.ADMIN_NOMBRE || 'Administrador', cfg.ADMIN_CALLMEBOT_APIKEY);
  if (emp && esSi_(cfg.AVISAR_ENCARGADO_EMPRESA) && emp.whatsapp) agregar(emp.whatsapp, emp.encargado || emp.nombre, emp.apikey);
  if (trab && esSi_(cfg.AVISAR_TRABAJADOR) && trab.whatsapp) agregar(trab.whatsapp, trab.nombre, trab.apikey);
  return lista;
}

function mensajeAviso_(nombre, items, cfg) {
  const lineas = items.map(it => {
    const icono = it.dias < 0 ? '🔴' : (it.dias <= it.umbralMin ? '🟠' : '🟡');
    const cuando = it.dias < 0 ? 'VENCIDO el ' + fechaCL_(it.fv)
      : it.dias === 0 ? 'Vence HOY (' + fechaCL_(it.fv) + ')'
        : 'Vence el ' + fechaCL_(it.fv) + ' (en ' + it.dias + (it.dias === 1 ? ' día)' : ' días)');
    return icono + ' *' + it.tipo + '*\n     ' + it.titular + (it.empresa ? ' · ' + it.empresa : '') + '\n     ' + cuando;
  });
  return '🔔 *' + (cfg.NOMBRE_SISTEMA || 'Acredita Montt') + '* — Aviso de vencimientos\n\n' +
    'Hola ' + nombre + ', estos documentos necesitan renovación:\n\n' + lineas.join('\n\n') +
    '\n\nRenueva a tiempo para no perder el acceso a faena.';
}

function resumenMeta_(items) {
  const t = items.map(it => it.tipo + ' de ' + it.titular + ': ' +
    (it.dias < 0 ? 'vencido el ' + fechaCL_(it.fv) : 'vence el ' + fechaCL_(it.fv) + ' (' + it.dias + ' días)')).join(' | ');
  return t.replace(/[\n\r\t]+/g, ' ').replace(/ {2,}/g, ' ').slice(0, 1000);
}

/**
 * Envía un WhatsApp con el proveedor configurado.
 * textoLibre → se usa con CallMeBot. parametrosMeta → variables {{1}}, {{2}} de la plantilla de Meta.
 */
function enviarWhatsApp_(tel, nombre, apikey, textoLibre, parametrosMeta, cfg) {
  const proveedor = String(cfg.PROVEEDOR_WHATSAPP || 'NINGUNO').toUpperCase();
  try {
    if (proveedor === 'TEXTMEBOT') {
      if (!cfg.TEXTMEBOT_APIKEY) return { ok: false, canal: 'TEXTMEBOT', detalle: 'Falta la ApiKey de TextMeBot en Configuración' };
      const url = 'https://api.textmebot.com/send.php?recipient=' + encodeURIComponent('+' + tel) +
        '&apikey=' + encodeURIComponent(cfg.TEXTMEBOT_APIKEY) + '&text=' + encodeURIComponent(textoLibre);
      const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      Utilities.sleep(6000); // pausa entre mensajes para que WhatsApp no bloquee el número
      const cuerpo = r.getContentText().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const bien = r.getResponseCode() === 200 && !/invalid|error|expired|not allowed|wrong|disconnected/i.test(cuerpo);
      return { ok: bien, canal: 'TEXTMEBOT', detalle: bien ? 'enviado' : cuerpo.slice(0, 180) };
    }
    if (proveedor === 'CALLMEBOT') {
      if (!apikey) return { ok: false, canal: 'CALLMEBOT', detalle: 'Falta la ApiKey de CallMeBot de este número' };
      const url = 'https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent('+' + tel) +
        '&text=' + encodeURIComponent(textoLibre) + '&apikey=' + encodeURIComponent(apikey);
      const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      Utilities.sleep(2500); // CallMeBot pide no enviar muy seguido
      const cuerpo = r.getContentText().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const bien = r.getResponseCode() === 200 && !/invalid|error|not active|wrong/i.test(cuerpo);
      return { ok: bien, canal: 'CALLMEBOT', detalle: bien ? 'enviado' : cuerpo.slice(0, 180) };
    }
    if (proveedor === 'META') {
      if (!cfg.META_TOKEN || !cfg.META_PHONE_NUMBER_ID) return { ok: false, canal: 'META', detalle: 'Faltan META_TOKEN o META_PHONE_NUMBER_ID' };
      const url = 'https://graph.facebook.com/' + (cfg.META_VERSION_API || 'v22.0') + '/' + cfg.META_PHONE_NUMBER_ID + '/messages';
      const cuerpo = {
        messaging_product: 'whatsapp', to: tel, type: 'template',
        template: {
          name: cfg.META_PLANTILLA || 'aviso_vencimiento', language: { code: cfg.META_IDIOMA || 'es' },
          components: [{ type: 'body', parameters: parametrosMeta.map(t => ({ type: 'text', text: String(t || '-') })) }]
        }
      };
      const r = UrlFetchApp.fetch(url, {
        method: 'post', contentType: 'application/json', payload: JSON.stringify(cuerpo),
        headers: { Authorization: 'Bearer ' + cfg.META_TOKEN }, muteHttpExceptions: true
      });
      if (r.getResponseCode() === 200) return { ok: true, canal: 'META', detalle: 'enviado' };
      let msg = r.getContentText();
      try { msg = JSON.parse(msg).error.message; } catch (e) { }
      return { ok: false, canal: 'META', detalle: String(msg).slice(0, 180) };
    }
    return { ok: true, canal: 'NINGUNO', detalle: 'sin WhatsApp (proveedor NINGUNO)' };
  } catch (e) {
    return { ok: false, canal: proveedor, detalle: String(e.message || e).slice(0, 180) };
  }
}

/** Indica si el servicio de WhatsApp elegido tiene sus datos completos. */
function estadoWhatsApp_(cfg) {
  const p = String(cfg.PROVEEDOR_WHATSAPP || 'NINGUNO').toUpperCase();
  if (p === 'NINGUNO') return { ok: true, proveedor: p, motivo: 'avisos por WhatsApp desactivados' };
  if (p === 'TEXTMEBOT' && !cfg.TEXTMEBOT_APIKEY) return { ok: false, proveedor: p, motivo: 'falta la ApiKey de TextMeBot' };
  if (p === 'META' && (!cfg.META_TOKEN || !cfg.META_PHONE_NUMBER_ID)) return { ok: false, proveedor: p, motivo: 'faltan el token o el Phone number ID de Meta' };
  if (p === 'CALLMEBOT' && !cfg.ADMIN_CALLMEBOT_APIKEY) return { ok: false, proveedor: p, motivo: 'falta tu ApiKey de CallMeBot' };
  if (['TEXTMEBOT', 'META', 'CALLMEBOT'].indexOf(p) < 0) return { ok: false, proveedor: p, motivo: 'el servicio "' + p + '" no existe' };
  if (!cfg.ADMIN_WHATSAPP) return { ok: true, proveedor: p, motivo: 'falta tu número de WhatsApp (solo avisará a encargados y trabajadores)' };
  return { ok: true, proveedor: p, motivo: '' };
}

/** Borra de la hoja Alertas los errores que solo eran falta de configuración. */
function limpiarErroresConfiguracion_() {
  const sh = hoja_('Alertas');
  const col = indicesColumnas_('Alertas').resultado;
  const n = sh.getLastRow() - 1;
  if (!col || n < 1) return;
  const v = sh.getRange(2, col, n, 1).getValues();
  for (let i = v.length - 1; i >= 0; i--) {
    if (/^ERROR (Falta la ApiKey de TextMeBot|Faltan META_TOKEN)/.test(String(v[i][0]))) sh.deleteRow(i + 2);
  }
}

/** Prueba de envío desde el panel o el menú. */
function probarWhatsApp(p) {
  const cfg = leerConfig_();
  const tel = normalizarTelefono_((p && p.telefono) || cfg.ADMIN_WHATSAPP, cfg.CODIGO_PAIS);
  if (!tel) return '⚠️ Primero escribe el WhatsApp del administrador en Configuración.';
  const estado = estadoWhatsApp_(cfg);
  if (!estado.ok) return '⚠️ WhatsApp no está configurado: ' + estado.motivo + '.';
  const apikey = (p && p.apikey) || cfg.ADMIN_CALLMEBOT_APIKEY;
  const r = enviarWhatsApp_(tel, cfg.ADMIN_NOMBRE || 'Administrador', apikey,
    '✅ Prueba de ' + (cfg.NOMBRE_SISTEMA || 'Acredita Montt') + ': los avisos por WhatsApp están funcionando.',
    [cfg.ADMIN_NOMBRE || 'Administrador', 'Mensaje de prueba: los avisos de Acredita Montt están funcionando'], cfg);
  return r.ok ? '✅ Mensaje de prueba enviado a +' + tel + ' por ' + r.canal + '. Revisa tu WhatsApp.'
    : '❌ No se pudo enviar (' + r.canal + '): ' + r.detalle;
}

function enviarCorreoResumen_(cfg, registros) {
  const filas = registros.map(r => '<tr><td>' + esc_(r.aviso) + '</td><td>' + esc_(r.tipo) + '</td><td>' + esc_(r.titular) +
    '</td><td>' + esc_(r.vence) + '</td><td>' + esc_(r.destinatario) + '</td><td>' + esc_(r.resultado) + '</td></tr>').join('');
  const html = '<div style="font-family:Arial"><h2 style="color:#0b4f6c">' + esc_(cfg.NOMBRE_SISTEMA) + ' — avisos de hoy</h2>' +
    '<table border="1" cellpadding="6" style="border-collapse:collapse;font-size:13px"><tr style="background:#e8f1f5">' +
    '<th>Aviso</th><th>Documento</th><th>Titular</th><th>Vence</th><th>Avisado a</th><th>Resultado</th></tr>' + filas + '</table></div>';
  try {
    MailApp.sendEmail({ to: cfg.EMAIL_RESUMEN, subject: cfg.NOMBRE_SISTEMA + ': ' + registros.length + ' avisos de vencimiento', htmlBody: html });
  } catch (e) { console.log('No se pudo enviar el correo: ' + e); }
}

function activarAvisoDiario_() {
  const cfg = leerConfig_();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'revisarVencimientos')
    .forEach(t => ScriptApp.deleteTrigger(t));
  let h = parseInt(cfg.HORA_AVISO, 10);
  if (isNaN(h) || h < 0 || h > 23) h = 8;
  ScriptApp.newTrigger('revisarVencimientos').timeBased().everyDays(1).atHour(h).inTimezone(ZONA_HORARIA).create();
  return h;
}

// ===========================================================================
//  CARPETA PARA LA EMPRESA MANDANTE
// ===========================================================================
function generarCarpetaMandante(p) {
  p = p || {};
  const ids = (p.trabajadorIds || []).map(String);
  if (!ids.length && !p.incluirEmpresa) throw new Error('Selecciona al menos un trabajador o marca "incluir documentos de la empresa".');
  const cfg = leerConfig_();
  const tipos = leer_('TiposDocumento');
  const mapTipos = indexar_(tipos);
  const trabajadores = leer_('Trabajadores');
  const empresas = leer_('Empresas');
  const mandante = p.mandanteId ? leer_('Mandantes').find(m => String(m.id) === String(p.mandanteId)) : null;
  const empresa = p.empresaId ? empresas.find(e => String(e.id) === String(p.empresaId)) : null;
  let exigidos = mandante ? resolverExigidos_(mandante.exigidos, tipos) : null;
  if (exigidos && !exigidos.length) exigidos = null; // mandante sin lista: se incluye todo lo vigente
  if (p.incluirEmpresa && !empresa) throw new Error('Para incluir los documentos de la empresa, elige la empresa contratista.');
  const docs = leer_('Documentos').filter(d => esSi_(d.vigente));

  const sello = Utilities.formatDate(new Date(), ZONA_HORARIA, 'yyyy-MM-dd HHmm');
  const nombreEnvio = limpiarNombre_(sello + ' - ' + (mandante ? mandante.nombre : 'Sin mandante') + (empresa ? ' - ' + empresa.nombre : ''));
  const carpeta = subcarpeta_(carpetaRaiz_(), 'Envíos a mandantes').createFolder(nombreEnvio);

  const blobs = [], filas = [], faltantes = [];
  let bytes = 0, incluidos = 0;

  const procesar = (ambito, titularId, titularNombre, destino) => {
    const propios = docs.filter(d => d.ambito === ambito && String(d.titularId) === String(titularId));
    const lista = exigidos
      ? exigidos.filter(t => String(t.ambito).toUpperCase() === ambito).map(t => ({ tipo: t, doc: propios.find(d => String(d.tipoId) === String(t.id)) }))
      : propios.map(d => ({ tipo: mapTipos[d.tipoId] || { id: d.tipoId, nombre: d.tipo }, doc: d }));
    lista.forEach(x => {
      const nombreTipo = x.tipo.nombre;
      if (!x.doc) { faltantes.push(titularNombre + ': ' + nombreTipo + ' (no cargado)'); filas.push([titularNombre, nombreTipo, '—', 'FALTA']); return; }
      const fv = aTextoFecha_(x.doc.fechaVencimiento);
      const st = estadoDoc_(fv, umbralesTipo_(x.tipo, cfg));
      if (st.estado === 'VENCIDO') {
        faltantes.push(titularNombre + ': ' + nombreTipo + ' (vencido el ' + fechaCL_(fv) + ')');
        filas.push([titularNombre, nombreTipo, fechaCL_(fv), 'VENCIDO']); return;
      }
      try {
        const f = DriveApp.getFileById(x.doc.archivoId);
        const nombre = limpiarNombre_(nombreTipo) + extension_(f.getName());
        const copia = f.makeCopy(nombre, destino);
        bytes += copia.getSize();
        if (bytes <= LIMITE_ZIP_BYTES) blobs.push(copia.getBlob().setName(destino.getName() + '/' + nombre));
        incluidos++;
        filas.push([titularNombre, nombreTipo, fv ? fechaCL_(fv) : 'No vence', st.estado]);
      } catch (e) {
        faltantes.push(titularNombre + ': ' + nombreTipo + ' (archivo no encontrado en Drive)');
        filas.push([titularNombre, nombreTipo, fechaCL_(fv), 'SIN ARCHIVO']);
      }
    });
  };

  if (p.incluirEmpresa && empresa) {
    procesar('EMPRESA', empresa.id, empresa.nombre, carpeta.createFolder('00 - Documentos empresa'));
  }
  const elegidos = trabajadores.filter(t => ids.indexOf(String(t.id)) >= 0);
  elegidos.forEach(t => {
    procesar('TRABAJADOR', t.id, t.nombre + ' (' + t.rut + ')', carpeta.createFolder(limpiarNombre_(t.rut + ' - ' + t.nombre)));
  });

  // Resumen en PDF
  const colores = { VIGENTE: '#1e7b4a', 'POR VENCER': '#b26a00', 'SIN VENCIMIENTO': '#1e7b4a', VENCIDO: '#b3261e', FALTA: '#b3261e', 'SIN ARCHIVO': '#b3261e' };
  const htmlFilas = filas.map(f => '<tr><td>' + esc_(f[0]) + '</td><td>' + esc_(f[1]) + '</td><td>' + esc_(f[2]) +
    '</td><td style="color:' + (colores[f[3]] || '#333') + ';font-weight:bold">' + esc_(f[3]) + '</td></tr>').join('');
  const html = '<html><body style="font-family:Arial;font-size:11px">' +
    '<h2 style="color:#0b4f6c;margin:0">' + esc_(cfg.NOMBRE_SISTEMA || 'Acredita Montt') + ' — Carpeta de acreditación</h2>' +
    '<p>Mandante: <b>' + esc_(mandante ? mandante.nombre : 'Sin mandante') + '</b><br>Empresa contratista: <b>' +
    esc_(empresa ? empresa.nombre : '—') + '</b><br>Fecha: ' + esc_(sello) + '<br>Trabajadores: ' + elegidos.length +
    ' · Documentos incluidos: ' + incluidos + ' · Pendientes: ' + faltantes.length + '</p>' +
    '<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr style="background:#e8f1f5">' +
    '<th>Titular</th><th>Documento</th><th>Vence</th><th>Estado</th></tr>' + htmlFilas + '</table></body></html>';
  const pdf = Utilities.newBlob(html, 'text/html', 'resumen.html').getAs('application/pdf').setName('00 - Resumen acreditación.pdf');
  const archivoResumen = carpeta.createFile(pdf);
  blobs.unshift(pdf);

  let zipUrl = '', avisoZip = '';
  if (bytes > LIMITE_ZIP_BYTES) avisoZip = 'Los archivos superan 45 MB: comparte la carpeta en vez del ZIP.';
  else {
    try { zipUrl = carpeta.createFile(Utilities.zip(blobs, nombreEnvio + '.zip')).getUrl(); }
    catch (e) { avisoZip = 'No se pudo crear el ZIP: ' + e.message; }
  }

  agregar_('Envios', {
    fecha: new Date(), mandante: mandante ? mandante.nombre : 'Sin mandante', empresa: empresa ? empresa.nombre : '',
    trabajadores: elegidos.map(t => t.nombre).join(', '), incluidos: incluidos, faltantes: faltantes.join(' | '),
    carpetaUrl: carpeta.getUrl(), zipUrl: zipUrl, resumenUrl: archivoResumen.getUrl()
  });

  return {
    nombre: nombreEnvio, carpetaUrl: carpeta.getUrl(), zipUrl: zipUrl, resumenUrl: archivoResumen.getUrl(),
    incluidos: incluidos, faltantes: faltantes, avisoZip: avisoZip, datos: datosIniciales()
  };
}

function resolverExigidos_(texto, tipos) {
  const out = [];
  String(texto || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).forEach(tok => {
    const t = tipos.find(x => String(x.id).toUpperCase() === tok.toUpperCase()) ||
      tipos.find(x => String(x.nombre).toUpperCase() === tok.toUpperCase());
    if (t && out.indexOf(t) < 0) out.push(t);
  });
  return out;
}

// ===========================================================================
//  GOOGLE DRIVE
// ===========================================================================
function carpetaRaiz_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_RAIZ_ID') || leerConfig_().CARPETA_RAIZ_ID;
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const f = DriveApp.createFolder('Acredita Montt - Documentos');
  props.setProperty('CARPETA_RAIZ_ID', f.getId());
  guardarConfigInterna_('CARPETA_RAIZ_ID', f.getId());
  return f;
}

function subcarpeta_(padre, nombre) {
  const it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

function carpetaTitular_(ambito, titularId) {
  const raiz = carpetaRaiz_();
  if (ambito === 'EMPRESA') {
    const e = leer_('Empresas').find(x => String(x.id) === String(titularId));
    return subcarpeta_(subcarpeta_(raiz, 'Empresas'), limpiarNombre_(e ? e.nombre : String(titularId)));
  }
  const t = leer_('Trabajadores').find(x => String(x.id) === String(titularId));
  if (!t) throw new Error('Trabajador no encontrado.');
  if (t.carpetaId) { try { return DriveApp.getFolderById(t.carpetaId); } catch (e) { } }
  const f = subcarpeta_(subcarpeta_(raiz, 'Trabajadores'), limpiarNombre_(t.rut + ' - ' + t.nombre));
  actualizar_('Trabajadores', t._fila, { carpetaId: f.getId() });
  return f;
}

// ===========================================================================
//  HERRAMIENTAS DE LA BASE DE DATOS
// ===========================================================================
function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (id) { try { return SpreadsheetApp.openById(id); } catch (e) { } }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('No se encontró la planilla. Ábrela y usa el menú Acredita Montt → Instalar.');
  return ss;
}

function hoja_(nombre) {
  const sh = ss_().getSheetByName(nombre);
  if (!sh) throw new Error('Falta la hoja "' + nombre + '". Usa el menú Acredita Montt → Instalar / reparar sistema.');
  return sh;
}

function encabezados_(sh) {
  return sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0].map(h => String(h).trim());
}

function leer_(nombre) {
  const sh = hoja_(nombre);
  const valores = sh.getDataRange().getValues();
  if (valores.length < 2) return [];
  const enc = valores[0].map(h => String(h).trim());
  const campos = ESQUEMAS[nombre].campos;
  const idx = campos.map(c => enc.indexOf(c[1]));
  const out = [];
  for (let r = 1; r < valores.length; r++) {
    const fila = valores[r];
    if (fila.every(v => v === '' || v === null)) continue;
    const o = { _fila: r + 1 };
    campos.forEach((c, i) => { o[c[0]] = idx[i] >= 0 ? fila[idx[i]] : ''; });
    if (o.id !== undefined) o.id = String(o.id).trim();
    out.push(o);
  }
  return out;
}

function indicesColumnas_(nombre) {
  const enc = encabezados_(hoja_(nombre));
  const mapa = {};
  ESQUEMAS[nombre].campos.forEach(c => { const i = enc.indexOf(c[1]); if (i >= 0) mapa[c[0]] = i + 1; });
  return mapa;
}

function filaDesdeObjeto_(nombre, enc, obj) {
  const campos = ESQUEMAS[nombre].campos;
  return enc.map(h => { const c = campos.find(x => x[1] === h); return c && obj[c[0]] !== undefined ? obj[c[0]] : ''; });
}

function agregar_(nombre, obj) {
  const sh = hoja_(nombre);
  sh.appendRow(filaDesdeObjeto_(nombre, encabezados_(sh), obj));
}

function agregarVarios_(nombre, objs) {
  if (!objs.length) return;
  const sh = hoja_(nombre);
  const enc = encabezados_(sh);
  const filas = objs.map(o => filaDesdeObjeto_(nombre, enc, o));
  sh.getRange(sh.getLastRow() + 1, 1, filas.length, enc.length).setValues(filas);
}

function actualizar_(nombre, fila, obj) {
  const sh = hoja_(nombre);
  const mapa = indicesColumnas_(nombre);
  Object.keys(obj).forEach(k => { if (mapa[k]) sh.getRange(fila, mapa[k]).setValue(obj[k]); });
}

function nuevoId_(nombre, registros) {
  const esq = ESQUEMAS[nombre];
  let max = 0;
  registros.forEach(r => {
    const m = String(r.id || '').match(/^([A-Z]+)(\d+)$/i);
    if (m && m[1].toUpperCase() === esq.prefijo) max = Math.max(max, parseInt(m[2], 10));
  });
  return esq.prefijo + String(max + 1).padStart(esq.digitos, '0');
}

/** Actualiza el nombre antiguo "Acredita Sur" en la planilla, la configuración y la carpeta de Drive. */
function migrarNombre_() {
  const viejo = 'Acredita Sur', nuevo = 'Acredita Montt';
  try {
    const ss = ss_();
    if (ss.getName() === viejo) ss.rename(nuevo);
    const sh = ss.getSheetByName('Config');
    if (sh) {
      const v = sh.getDataRange().getValues();
      const i = v.findIndex(r => String(r[0]).trim() === 'NOMBRE_SISTEMA');
      if (i >= 0 && String(v[i][1]).trim() === viejo) sh.getRange(i + 1, 2).setValue(nuevo);
    }
    const id = PropertiesService.getScriptProperties().getProperty('CARPETA_RAIZ_ID');
    if (id) {
      const f = DriveApp.getFolderById(id);
      if (f.getName() === viejo + ' - Documentos') f.setName(nuevo + ' - Documentos');
    }
  } catch (e) { console.log('migrarNombre_: ' + e); }
}

/** Si alguien escribe filas directo en la planilla sin ID, se lo asigna. */
function asegurarIds_() {
  ['Empresas', 'Trabajadores', 'TiposDocumento', 'Mandantes'].forEach(nombre => {
    const regs = leer_(nombre);
    const faltan = regs.filter(r => !r.id && String(r.nombre).trim());
    if (!faltan.length) return;
    faltan.forEach(r => {
      r.id = nuevoId_(nombre, regs);
      const cambio = { id: r.id };
      if (nombre === 'Empresas' && !r.activa) cambio.activa = 'SI';
      if (nombre !== 'Empresas' && !r.activo) cambio.activo = 'SI';
      actualizar_(nombre, r._fila, cambio);
    });
  });
}

function leerConfig_() {
  const c = {};
  const sh = ss_().getSheetByName('Config');
  if (sh) {
    sh.getDataRange().getValues().slice(1).forEach(r => {
      if (r[0]) c[String(r[0]).trim()] = r[1] === null || r[1] === undefined ? '' : String(r[1]).trim();
    });
  }
  CONFIG_DEFECTO.forEach(d => { if (c[d[0]] === undefined) c[d[0]] = String(d[1]); });
  const props = PropertiesService.getScriptProperties();
  SECRETOS.forEach(k => {
    const p = props.getProperty(k);
    if (p) c[k] = p; else if (String(c[k]).indexOf('•') === 0) c[k] = '';
  });
  return c;
}

function guardarConfigInterna_(clave, valor) {
  const sh = ss_().getSheetByName('Config');
  if (!sh) return;
  const v = sh.getDataRange().getValues();
  const i = v.findIndex(r => String(r[0]).trim() === clave);
  if (i >= 0) sh.getRange(i + 1, 2).setValue(valor);
}

function formatearEncabezado_(sh, columnas) {
  sh.getRange(1, 1, 1, columnas).setFontWeight('bold').setBackground('#0b4f6c').setFontColor('#ffffff');
  sh.setFrozenRows(1);
}

function formatoColumna_(nombre, campo, formato) {
  const col = indicesColumnas_(nombre)[campo];
  if (col) hoja_(nombre).getRange(2, col, hoja_(nombre).getMaxRows() - 1, 1).setNumberFormat(formato);
}

function coloresEstado_() {
  const sh = hoja_('Documentos');
  const col = indicesColumnas_('Documentos').estado;
  if (!col) return;
  const rango = sh.getRange(2, col, sh.getMaxRows() - 1, 1);
  const regla = (texto, fondo, color) => SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo(texto).setBackground(fondo).setFontColor(color).setRanges([rango]).build();
  sh.setConditionalFormatRules([
    regla('VENCIDO', '#fde2e1', '#b3261e'), regla('POR VENCER', '#fff1d6', '#8a5300'),
    regla('VIGENTE', '#dcf3e5', '#1e7b4a'), regla('SIN VENCIMIENTO', '#e8f1f5', '#0b4f6c')
  ]);
}

function validacionesSiNo_() {
  const regla = SpreadsheetApp.newDataValidation().requireValueInList(['SI', 'NO'], true).setAllowInvalid(true).build();
  [['Empresas', 'activa'], ['Trabajadores', 'activo'], ['TiposDocumento', 'activo'], ['Mandantes', 'activo']].forEach(x => {
    const col = indicesColumnas_(x[0])[x[1]];
    if (col) hoja_(x[0]).getRange(2, col, hoja_(x[0]).getMaxRows() - 1, 1).setDataValidation(regla);
  });
  const ambito = SpreadsheetApp.newDataValidation().requireValueInList(['TRABAJADOR', 'EMPRESA'], true).build();
  const c = indicesColumnas_('TiposDocumento').ambito;
  if (c) hoja_('TiposDocumento').getRange(2, c, hoja_('TiposDocumento').getMaxRows() - 1, 1).setDataValidation(ambito);
}

// ===========================================================================
//  UTILIDADES (fechas, textos, teléfonos)
// ===========================================================================
function esSi_(v) { return ['SI', 'SÍ', 'TRUE', 'X', '1', 'YES'].indexOf(String(v).trim().toUpperCase()) >= 0; }
function indexar_(lista) { const m = {}; lista.forEach(x => { m[String(x.id)] = x; }); return m; }
function pad2_(n) { return String(n).padStart(2, '0'); }

function aTextoFecha_(v) {
  if (v === null || v === undefined || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, ZONA_HORARIA, 'yyyy-MM-dd');
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad2_(m[2]) + '-' + pad2_(m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) return m[3] + '-' + pad2_(m[2]) + '-' + pad2_(m[1]);
  return '';
}

/** Fecha a mediodía para que nunca cambie de día por la zona horaria. */
function aFecha_(texto) {
  const t = aTextoFecha_(texto);
  if (!t) return '';
  const p = t.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
}

function hoyTexto_() { return Utilities.formatDate(new Date(), ZONA_HORARIA, 'yyyy-MM-dd'); }

function diasHasta_(texto) {
  if (!texto) return null;
  const a = hoyTexto_().split('-').map(Number), b = texto.split('-').map(Number);
  return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 864e5);
}

function fechaCL_(texto) { if (!texto) return ''; const p = String(texto).split('-'); return p[2] + '-' + p[1] + '-' + p[0]; }

function parseDias_(s) {
  const out = [];
  String(s || '').split(/[,;.\/\s]+/).forEach(x => {
    const n = parseInt(x, 10);
    if (!isNaN(n) && n > 0 && n <= 365 && out.indexOf(n) < 0) out.push(n);
  });
  return out.sort((a, b) => b - a);
}

function umbralesTipo_(tipo, cfg) {
  const propios = tipo ? parseDias_(tipo.diasAviso) : [];
  if (propios.length) return propios;
  const generales = parseDias_(cfg.DIAS_AVISO);
  return generales.length ? generales : [30, 7];
}

function estadoDoc_(fechaTexto, umbrales) {
  const fv = aTextoFecha_(fechaTexto);
  if (!fv) return { dias: '', estado: 'SIN VENCIMIENTO' };
  const d = diasHasta_(fv);
  if (d < 0) return { dias: d, estado: 'VENCIDO' };
  if (d <= umbrales[0]) return { dias: d, estado: 'POR VENCER' };
  return { dias: d, estado: 'VIGENTE' };
}

function normalizarTelefono_(t, codigo) {
  let d = String(t || '').replace(/\D/g, '');
  if (!d) return '';
  codigo = String(codigo || '56').replace(/\D/g, '') || '56';
  if (d.indexOf('00') === 0) d = d.slice(2);
  if (d.indexOf(codigo) === 0 && d.length > 9) return d;
  if (codigo === '56' && d.length === 8) return '569' + d;
  return codigo + d;
}

function limpiarNombre_(s) { return String(s || '').replace(/[\\\/:*?"<>|#%]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 150); }

function extension_(nombre) { const m = String(nombre || '').match(/\.[A-Za-z0-9]{1,5}$/); return m ? m[0].toLowerCase() : ''; }

function esc_(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/** Convierte fechas a texto para poder enviarlas al panel. */
function limpiarRegistro_(o) {
  const r = {};
  Object.keys(o).forEach(k => {
    const v = o[k];
    if (Object.prototype.toString.call(v) === '[object Date]') r[k] = aTextoFecha_(v);
    else r[k] = v === null || v === undefined ? '' : v;
  });
  return r;
}

function limpiarRegistroHora_(o) {
  const r = {};
  Object.keys(o).forEach(k => {
    const v = o[k];
    if (Object.prototype.toString.call(v) === '[object Date]') r[k] = isNaN(v.getTime()) ? '' : Utilities.formatDate(v, ZONA_HORARIA, 'dd-MM-yyyy HH:mm');
    else r[k] = v === null || v === undefined ? '' : v;
  });
  return r;
}
