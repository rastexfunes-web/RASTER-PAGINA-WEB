// Lee el catálogo (colegios + productos) desde la Google Sheet vía Apps Script.
let cache = { data: null, at: 0 };

async function obtenerCatalogo({ fresco = false } = {}) {
  const url = process.env.SHEETS_URL;
  if (!url) throw new Error('Falta la variable SHEETS_URL en Vercel');
  if (!fresco && cache.data && Date.now() - cache.at < 60 * 1000) return cache.data;
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error('No se pudo leer la planilla (' + r.status + ')');
  const data = await r.json();
  cache = { data, at: Date.now() };
  return data;
}

// Precio de un talle: si está en talles de niños usa precio_ninos, si no precio_adultos.
function precioDe(producto, talle) {
  const t = String(talle).trim();
  if ((producto.talles_ninos || []).includes(t)) return Number(producto.precio_ninos) || 0;
  if ((producto.talles_adultos || []).includes(t)) return Number(producto.precio_adultos) || 0;
  return null;
}

function borrarCache() { cache = { data: null, at: 0 }; }

module.exports = { obtenerCatalogo, precioDe, borrarCache };
