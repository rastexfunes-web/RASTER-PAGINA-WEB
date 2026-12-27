const { obtenerCatalogo } = require('../lib/catalogo');

module.exports = async (req, res) => {
  try {
    const data = await obtenerCatalogo();
    // La página ve los cambios de la planilla en ~1 minuto.
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(data);
  } catch (e) {
    console.error('catalogo:', e);
    return res.status(500).json({ error: e.message });
  }
};
