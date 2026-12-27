/**
 * RASTER UNIFORMES — Google Apps Script
 * Pegar este código en la planilla: Extensiones > Apps Script.
 *
 * Hace tres cosas:
 *  - doGet  → devuelve el catálogo (pestañas "Colegios" y "Productos") a la página.
 *  - doPost → recibe los pedidos YA PAGADOS (los manda el servidor cuando Mercado Pago
 *             aprueba el pago) y los escribe en la pestaña "Pedidos", una fila por prenda.
 *  - doPost → también recibe lo que carga el administrador desde el panel de la página
 *             (colegios, productos, precios y fotos). Las fotos se guardan en tu Google Drive.
 *
 * IMPORTANTE: cambiá la CLAVE de abajo por una tuya y poné la misma en Vercel
 * (variable SHEETS_SECRET). Así nadie más puede escribir en tu planilla.
 */

const CLAVE = 'CAMBIAR-POR-UNA-CLAVE-LARGA';

const HOJA_COLEGIOS = 'Colegios';
const HOJA_PRODUCTOS = 'Productos';
const HOJA_PEDIDOS = 'Pedidos';
const CARPETA_FOTOS = 'RASTER Tienda - Fotos';

const COLS_COLEGIOS = ['id', 'nombre', 'subtitulo', 'logo', 'color', 'activo'];
const COLS_PRODUCTOS = ['colegio', 'id', 'nombre', 'descripcion', 'foto',
  'talles_ninos', 'precio_ninos', 'talles_adultos', 'precio_adultos', 'activo'];
const COLS_PEDIDOS = ['N° Pedido', 'Fecha', 'ID Pago MP', 'Referencia', 'Estado',
  'Nombre', 'Apellido', 'Teléfono', 'Email', 'Alumno / Curso', 'Colegio',
  'Producto', 'Talle', 'Cantidad', 'Precio Unit.', 'Subtotal', 'Total Pedido', 'Entregado'];

/* ---------- CATÁLOGO (lo lee la página) ----------
 * Sin parámetros: solo lo activo (para la tienda).
 * ?todos=1&clave=...: todo, incluido lo oculto (para el panel de administración).
 */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const todos = p.todos === '1' && p.clave === CLAVE;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const colegios = leerTabla_(ss.getSheetByName(HOJA_COLEGIOS))
    .filter(c => c.id && (todos || esActivo_(c.activo)))
    .map(c => ({
      id: String(c.id).trim(),
      nombre: String(c.nombre || ''),
      subtitulo: String(c.subtitulo || ''),
      logo: String(c.logo || ''),
      color: String(c.color || ''),
      activo: esActivo_(c.activo)
    }));
  const idsColegios = new Set(colegios.map(c => c.id));
  const productos = leerTabla_(ss.getSheetByName(HOJA_PRODUCTOS))
    .filter(x => x.id && (todos || esActivo_(x.activo)) && idsColegios.has(String(x.colegio).trim()))
    .map(x => ({
      colegio: String(x.colegio).trim(),
      id: String(x.id).trim(),
      nombre: String(x.nombre || ''),
      descripcion: String(x.descripcion || ''),
      foto: String(x.foto || ''),
      talles_ninos: lista_(x.talles_ninos),
      precio_ninos: Number(x.precio_ninos) || 0,
      talles_adultos: lista_(x.talles_adultos),
      precio_adultos: Number(x.precio_adultos) || 0,
      activo: esActivo_(x.activo)
    }));
  return json_({ colegios: colegios, productos: productos });
}

/* ---------- ESCRITURAS (las manda el servidor de la página) ---------- */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.clave !== CLAVE) return json_({ ok: false, error: 'clave incorrecta' });
    switch (d.accion || 'pedido') {
      case 'pedido': return json_(registrarPedido_(d));
      case 'guardarColegio': return json_(guardarColegio_(d.datos || {}));
      case 'guardarProducto': return json_(guardarProducto_(d.datos || {}));
      case 'subirFoto': return json_(subirFoto_(d.datos || {}));
      default: return json_({ ok: false, error: 'acción desconocida' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- pedidos pagados ---------- */
function registrarPedido_(d) {
  const hoja = asegurarHoja_(SpreadsheetApp.getActiveSpreadsheet(), HOJA_PEDIDOS, COLS_PEDIDOS);
  const ultima = hoja.getLastRow();

  // Mercado Pago avisa varias veces el mismo pago: si ya está, no lo duplica.
  if (ultima > 1) {
    const ids = hoja.getRange(2, 3, ultima - 1, 1).getValues().map(r => String(r[0]));
    if (ids.indexOf(String(d.pago_id)) !== -1) return { ok: true, duplicado: true };
  }

  const props = PropertiesService.getScriptProperties();
  const nro = Number(props.getProperty('ULTIMO_PEDIDO') || 0) + 1;
  props.setProperty('ULTIMO_PEDIDO', String(nro));
  const nroTxt = 'RASTER-' + String(nro).padStart(4, '0');

  const c = d.cliente || {};
  const filas = (d.items || []).map(it => [
    nroTxt, new Date(), String(d.pago_id), d.referencia || '', 'PAGADO',
    c.nombre || '', c.apellido || '', c.telefono || '', c.email || '', c.alumno || '',
    it.colegio || '', it.producto || '', String(it.talle || ''), Number(it.cantidad) || 0,
    Number(it.precio) || 0, (Number(it.precio) || 0) * (Number(it.cantidad) || 0),
    Number(d.total) || 0, false
  ]);
  if (filas.length) {
    const desde = hoja.getLastRow() + 1;
    hoja.getRange(desde, 1, filas.length, COLS_PEDIDOS.length).setValues(filas);
    hoja.getRange(desde, 2, filas.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
    hoja.getRange(desde, 15, filas.length, 3).setNumberFormat('$#,##0');
    hoja.getRange(desde, 18, filas.length, 1).insertCheckboxes();
  }
  return { ok: true, pedido: nroTxt };
}

/* ---------- panel de administración ---------- */
function guardarColegio_(c) {
  if (!c.id) throw new Error('Falta el id del colegio');
  const hoja = asegurarHoja_(SpreadsheetApp.getActiveSpreadsheet(), HOJA_COLEGIOS, COLS_COLEGIOS);
  guardarFila_(hoja, r => String(r.id).trim() === c.id, {
    id: c.id, nombre: c.nombre, subtitulo: c.subtitulo, logo: c.logo, color: c.color,
    activo: c.activo ? 'SI' : 'NO'
  });
  return { ok: true };
}

function guardarProducto_(p) {
  if (!p.id || !p.colegio) throw new Error('Faltan datos del producto');
  const hoja = asegurarHoja_(SpreadsheetApp.getActiveSpreadsheet(), HOJA_PRODUCTOS, COLS_PRODUCTOS);
  guardarFila_(hoja, r => String(r.colegio).trim() === p.colegio && String(r.id).trim() === p.id, {
    colegio: p.colegio, id: p.id, nombre: p.nombre, descripcion: p.descripcion, foto: p.foto,
    talles_ninos: (p.talles_ninos || []).join(','), precio_ninos: Number(p.precio_ninos) || 0,
    talles_adultos: (p.talles_adultos || []).join(','), precio_adultos: Number(p.precio_adultos) || 0,
    activo: p.activo ? 'SI' : 'NO'
  });
  return { ok: true };
}

// Guarda la foto en una carpeta de tu Drive, visible para cualquiera con el link, y devuelve la URL.
function subirFoto_(f) {
  if (!f.base64) throw new Error('Falta la imagen');
  const tipo = /^image\/(jpeg|png|webp)$/.test(f.tipo || '') ? f.tipo : 'image/jpeg';
  const blob = Utilities.newBlob(Utilities.base64Decode(f.base64), tipo,
    (f.nombre || 'foto') + '-' + Date.now() + (tipo === 'image/png' ? '.png' : tipo === 'image/webp' ? '.webp' : '.jpg'));
  const archivo = carpetaFotos_().createFile(blob);
  archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, url: 'https://lh3.googleusercontent.com/d/' + archivo.getId() + '=w1200' };
}

function carpetaFotos_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_FOTOS_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const carpeta = DriveApp.createFolder(CARPETA_FOTOS);
  props.setProperty('CARPETA_FOTOS_ID', carpeta.getId());
  return carpeta;
}

// Actualiza la fila que cumple la condición, o agrega una nueva al final.
function guardarFila_(hoja, coincide, valores) {
  const datos = hoja.getDataRange().getValues();
  const cab = datos[0].map(x => String(x).trim().toLowerCase());
  let fila = -1;
  for (let i = 1; i < datos.length; i++) {
    const o = {}; cab.forEach((k, j) => o[k] = datos[i][j]);
    if (coincide(o)) { fila = i + 1; break; }
  }
  if (fila === -1) fila = hoja.getLastRow() + 1;
  Object.keys(valores).forEach(k => {
    const col = cab.indexOf(k);
    if (col === -1) return;
    const celda = hoja.getRange(fila, col + 1);
    if (k.indexOf('talles') === 0) celda.setNumberFormat('@'); // talles como texto
    celda.setValue(valores[k] === undefined || valores[k] === null ? '' : valores[k]);
  });
}

/* ---------- PREPARAR LA PLANILLA (correr UNA vez a mano) ---------- */
function prepararPlanilla() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const col = asegurarHoja_(ss, HOJA_COLEGIOS, COLS_COLEGIOS);
  if (col.getLastRow() < 2) {
    col.getRange(2, 1, 2, COLS_COLEGIOS.length).setValues([
      ['colegio-rosario', 'Colegio Rosario', 'Uniforme oficial', '', '#8B0030', 'SI'],
      ['colegio-ejemplo', 'Colegio Ejemplo', 'Nivel inicial y primario', '', '#1E3A8A', 'SI']
    ]);
  }
  const pro = asegurarHoja_(ss, HOJA_PRODUCTOS, COLS_PRODUCTOS);
  if (pro.getLastRow() < 2) {
    pro.getRange('F:F').setNumberFormat('@');
    pro.getRange('H:H').setNumberFormat('@');
    pro.getRange(2, 1, 3, COLS_PRODUCTOS.length).setValues([
      ['colegio-rosario', 'chomba', 'Chomba piqué', 'Bordado del colegio', '',
        '4,6,8,10,12,14', 18000, '16,S,M,L,XL,XXL', 20000, 'SI'],
      ['colegio-rosario', 'buzo', 'Buzo frisa', 'Con capucha', '',
        '4,6,8,10,12,14', 32000, '16,S,M,L,XL,XXL', 36000, 'SI'],
      ['colegio-ejemplo', 'remera', 'Remera educación física', '', '',
        '2,4,6,8,10,12', 14000, 'S,M,L', 16000, 'SI']
    ]);
  }
  asegurarHoja_(ss, HOJA_PEDIDOS, COLS_PEDIDOS);
  carpetaFotos_(); // crea la carpeta de fotos y pide el permiso de Drive
}

/* ---------- utilidades ---------- */
function asegurarHoja_(ss, nombre, columnas) {
  let h = ss.getSheetByName(nombre);
  if (!h) h = ss.insertSheet(nombre);
  if (h.getLastRow() === 0) {
    h.getRange(1, 1, 1, columnas.length).setValues([columnas])
      .setFontWeight('bold').setBackground('#1A1A1A').setFontColor('#FFFFFF');
    h.setFrozenRows(1);
  }
  return h;
}
function leerTabla_(hoja) {
  if (!hoja || hoja.getLastRow() < 2) return [];
  const v = hoja.getDataRange().getValues();
  const cab = v.shift().map(x => String(x).trim().toLowerCase());
  return v.map(f => { const o = {}; cab.forEach((k, i) => o[k] = f[i]); return o; });
}
function lista_(v) {
  return String(v === undefined || v === null ? '' : v)
    .split(/[,;]/).map(s => s.trim()).filter(Boolean);
}
function esActivo_(v) {
  const s = String(v).trim().toUpperCase();
  return s === '' || s === 'SI' || s === 'SÍ' || s === 'TRUE' || s === '1';
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
