const { MercadoPagoConfig, Payment } = require('mercadopago');

// Mercado Pago llama acá cada vez que cambia un pago.
// Solo cuando el pago está APROBADO se escribe el pedido en la planilla.
module.exports = async (req, res) => {
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const q = req.query || {};
    const tipo = body.type || q.type || q.topic || '';
    const pagoId = (body.data && body.data.id) || q['data.id'] || (tipo === 'payment' ? q.id : null);

    if (!String(tipo).startsWith('payment') || !pagoId) return res.status(200).json({ ok: true, ignorado: true });

    // Se consulta el pago directo a Mercado Pago: un aviso falso no puede marcar nada como pagado.
    const client = new MercadoPagoConfig({ accessToken: process.env.MP_ACCESS_TOKEN, options: { timeout: 8000 } });
    const pago = await new Payment(client).get({ id: pagoId });

    if (pago.status !== 'approved') return res.status(200).json({ ok: true, estado: pago.status });

    const m = pago.metadata || {};
    const r = await fetch(process.env.SHEETS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        clave: process.env.SHEETS_SECRET,
        pago_id: String(pago.id),
        referencia: m.referencia || pago.external_reference || '',
        cliente: m.cliente || {},
        items: m.items || [],
        total: pago.transaction_amount
      }),
      redirect: 'follow'
    });
    const resp = await r.json().catch(() => ({}));
    if (!resp.ok) {
      console.error('Planilla rechazó el pedido:', resp);
      return res.status(500).json({ ok: false }); // Mercado Pago reintenta más tarde
    }
    console.log('Pedido registrado', resp.pedido || '(ya estaba)', 'pago', pago.id);
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('webhook:', e);
    return res.status(500).json({ ok: false });
  }
};
