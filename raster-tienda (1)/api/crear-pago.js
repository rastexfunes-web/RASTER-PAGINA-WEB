const crypto = require('crypto');
const { MercadoPagoConfig, Preference } = require('mercadopago');
const { obtenerCatalogo, precioDe } = require('../lib/catalogo');

const limpiar = (v, max = 80) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const c = body.cliente || {};
    const cliente = {
      nombre: limpiar(c.nombre, 50),
      apellido: limpiar(c.apellido, 50),
      telefono: limpiar(c.telefono, 30),
      email: limpiar(c.email, 80),
      alumno: limpiar(c.alumno, 100)
    };
    if (!cliente.nombre || !cliente.apellido || !cliente.telefono) {
      return res.status(400).json({ error: 'Completá nombre, apellido y teléfono.' });
    }

    const pedidos = Array.isArray(body.items) ? body.items.slice(0, 50) : [];
    if (!pedidos.length) return res.status(400).json({ error: 'El carrito está vacío.' });

    // Los precios se calculan acá con la planilla, nunca con lo que manda el navegador.
    const { colegios, productos } = await obtenerCatalogo({ fresco: true });
    const items = [];
    for (const p of pedidos) {
      const prod = productos.find(x => x.id === String(p.productoId) && x.colegio === String(p.colegioId));
      const cant = Math.floor(Number(p.cantidad));
      if (!prod || !(cant >= 1 && cant <= 99)) {
        return res.status(400).json({ error: 'Hay un producto que ya no está disponible. Revisá el carrito.' });
      }
      const precio = precioDe(prod, p.talle);
      if (!precio) return res.status(400).json({ error: `El talle ${p.talle} de ${prod.nombre} no está disponible.` });
      const col = colegios.find(x => x.id === prod.colegio);
      items.push({
        colegio: col ? col.nombre : prod.colegio,
        producto: prod.nombre,
        producto_id: prod.id,
        talle: String(p.talle),
        cantidad: cant,
        precio
      });
    }
    const total = items.reduce((s, i) => s + i.precio * i.cantidad, 0);
    const referencia = 'WEB-' + Date.now().toString(36).toUpperCase() + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();

    const host = process.env.SITE_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
    const client = new MercadoPagoConfig({ accessToken: process.env.MP_ACCESS_TOKEN, options: { timeout: 8000 } });

    const pref = await new Preference(client).create({
      body: {
        items: items.map((i, n) => ({
          id: `${i.producto_id}-${i.talle}-${n}`,
          title: `${i.producto} - Talle ${i.talle} (${i.colegio})`.slice(0, 250),
          quantity: i.cantidad,
          unit_price: i.precio,
          currency_id: 'ARS',
          category_id: 'fashion'
        })),
        payer: { name: cliente.nombre, surname: cliente.apellido, ...(cliente.email ? { email: cliente.email } : {}) },
        external_reference: referencia,
        // Todo el pedido viaja con el pago, así el webhook lo puede escribir en la planilla.
        metadata: { referencia, cliente, items, total },
        notification_url: `${host}/api/webhook`,
        back_urls: {
          success: `${host}/?pago=ok`,
          pending: `${host}/?pago=pendiente`,
          failure: `${host}/?pago=error`
        },
        auto_return: 'approved',
        statement_descriptor: 'RASTER UNIFORMES'
      }
    });

    return res.status(200).json({ url: pref.init_point, referencia });
  } catch (e) {
    console.error('crear-pago:', e);
    return res.status(500).json({ error: 'No pudimos iniciar el pago. Probá de nuevo en un momento.' });
  }
};
