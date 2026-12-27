const crypto = require('crypto');
const { borrarCache } = require('../lib/catalogo');

// Panel de administración. La contraseña está SOLO en Vercel (variable ADMIN_PASSWORD).
const HORAS_SESION = 12;

const secreto = () => (process.env.ADMIN_PASSWORD || '') + '|' + (process.env.SHEETS_SECRET || '');
const firmar = exp => crypto.createHmac('sha256', secreto()).update(String(exp)).digest('hex');
const igual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
function tokenValido(t) {
  const [exp, firma] = String(t || '').split('.');
  return Number(exp) > Date.now() && !!firma && igual(firma, firmar(exp));
}

const txt = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const slug = v => txt(v, 60).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const url = v => { const u = txt(v, 500); return /^https:\/\//i.test(u) ? u : ''; };
const talles = v => (Array.isArray(v) ? v : String(v || '').split(/[,;]/))
  .map(t => txt(t, 10)).filter(Boolean).slice(0, 30);
const precio = v => Math.max(0, Math.min(10000000, Math.round(Number(v) || 0)));

async function planilla(accion, datos) {
  const r = await fetch(process.env.SHEETS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ clave: process.env.SHEETS_SECRET, accion, datos }),
    redirect: 'follow'
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.error || 'La planilla no respondió');
  return j;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  if (!process.env.ADMIN_PASSWORD) return res.status(500).json({ error: 'Falta configurar ADMIN_PASSWORD en Vercel.' });

  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});

    if (b.accion === 'login') {
      if (!igual(b.password || '', process.env.ADMIN_PASSWORD)) {
        await new Promise(r => setTimeout(r, 800)); // frena intentos repetidos
        return res.status(401).json({ error: 'Contraseña incorrecta' });
      }
      const exp = Date.now() + HORAS_SESION * 3600 * 1000;
      return res.status(200).json({ token: exp + '.' + firmar(exp) });
    }

    if (!tokenValido(b.token)) return res.status(401).json({ error: 'La sesión venció. Ingresá de nuevo.' });

    if (b.accion === 'catalogo') {
      const u = new URL(process.env.SHEETS_URL);
      u.searchParams.set('todos', '1'); u.searchParams.set('clave', process.env.SHEETS_SECRET);
      const r = await fetch(u, { redirect: 'follow' });
      return res.status(200).json(await r.json());
    }

    const d = b.datos || {};

    if (b.accion === 'guardarColegio') {
      const id = slug(d.id || d.nombre);
      if (!id || !txt(d.nombre, 80)) return res.status(400).json({ error: 'Poné el nombre del colegio.' });
      const color = /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color : '';
      await planilla('guardarColegio', { id, nombre: txt(d.nombre, 80), subtitulo: txt(d.subtitulo, 100), logo: url(d.logo), color, activo: !!d.activo });
      borrarCache();
      return res.status(200).json({ ok: true, id });
    }

    if (b.accion === 'guardarProducto') {
      const colegio = slug(d.colegio), id = slug(d.id || d.nombre);
      const tn = talles(d.talles_ninos), ta = talles(d.talles_adultos);
      if (!colegio || !id || !txt(d.nombre, 80)) return res.status(400).json({ error: 'Poné el nombre del producto.' });
      if (!tn.length && !ta.length) return res.status(400).json({ error: 'Cargá al menos un talle.' });
      if ((tn.length && !precio(d.precio_ninos)) || (ta.length && !precio(d.precio_adultos))) return res.status(400).json({ error: 'Cada grupo de talles necesita su precio.' });
      await planilla('guardarProducto', {
        colegio, id, nombre: txt(d.nombre, 80), descripcion: txt(d.descripcion, 200), foto: url(d.foto),
        talles_ninos: tn, precio_ninos: precio(d.precio_ninos), talles_adultos: ta, precio_adultos: precio(d.precio_adultos),
        activo: !!d.activo
      });
      borrarCache();
      return res.status(200).json({ ok: true, id });
    }

    if (b.accion === 'subirFoto') {
      const base64 = String(d.base64 || '');
      if (!/^[A-Za-z0-9+/=]+$/.test(base64) || base64.length > 3_500_000) return res.status(400).json({ error: 'La imagen no es válida o es muy pesada.' });
      const tipo = ['image/jpeg', 'image/png', 'image/webp'].includes(d.tipo) ? d.tipo : 'image/jpeg';
      const r = await planilla('subirFoto', { base64, tipo, nombre: slug(d.nombre) || 'foto' });
      return res.status(200).json({ url: r.url });
    }

    return res.status(400).json({ error: 'Acción desconocida' });
  } catch (e) {
    console.error('admin:', e);
    return res.status(500).json({ error: 'No se pudo guardar: ' + e.message });
  }
};
