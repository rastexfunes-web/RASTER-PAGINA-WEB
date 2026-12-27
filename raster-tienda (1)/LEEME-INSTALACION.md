# RASTER Uniformes — Tienda online multi-colegio

**Cómo funciona:**
1. El cliente entra, elige su colegio y arma el carrito (talle + cantidad por prenda).
2. Completa nombre, apellido, teléfono (y opcional email y alumno/curso).
3. Lo mandamos a pagar a **Mercado Pago Checkout Pro**.
4. **Recién cuando Mercado Pago aprueba el pago**, el pedido se escribe solo en la planilla, pestaña **Pedidos**, una fila por prenda con su talle y cantidad. Si el pago queda pendiente (efectivo, Rapipago), se escribe cuando se acredite. Si falla, no se escribe nada.

Los colegios, productos, talles y precios **se manejan desde la misma planilla**: cambiás algo ahí y la página lo muestra en ~1 minuto.

---

## Paso 1 — Planilla de Google

1. Creá una planilla nueva en Google Sheets, por ejemplo "RASTER Uniformes - Tienda".
2. Menú **Extensiones → Apps Script**. Borrá lo que haya y pegá todo el archivo `google-apps-script.gs`.
3. En la línea `const CLAVE = '...'` poné una clave tuya larga (ej: `RasterTienda-2026-x8Kq3`). **Anotala**, va también en Vercel.
4. Guardá. Arriba elegí la función **prepararPlanilla** y tocá **Ejecutar** (te va a pedir permisos: aceptá). Esto crea las pestañas *Colegios*, *Productos* y *Pedidos* con ejemplos, y la carpeta **RASTER Tienda - Fotos** en tu Google Drive (ahí se guardan las fotos que subas desde el panel). Google te va a pedir permiso para la planilla y para Drive: aceptá los dos.
5. **Implementar → Nueva implementación** → tipo **Aplicación web**:
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier usuario**
   - Copiá la **URL** que termina en `/exec`.

> Si más adelante cambiás el código del Apps Script: Implementar → Administrar implementaciones → editar (lápiz) → Versión: **Nueva versión**. Así la URL sigue siendo la misma.

## Paso 2 — Cargar colegios y productos

**Pestaña Colegios**

| id | nombre | subtitulo | logo | color | activo |
|---|---|---|---|---|---|
| colegio-rosario | Colegio Rosario | Uniforme oficial | (URL de Imgur, opcional) | #8B0030 | SI |

- `id`: corto, en minúscula, sin espacios ni tildes (se usa en el link: `tusitio.com.ar/#/colegio-rosario`, ideal para mandarle a cada colegio su link directo).
- `activo`: SI / NO para mostrar u ocultar.

**Pestaña Productos**

| colegio | id | nombre | descripcion | foto | talles_ninos | precio_ninos | talles_adultos | precio_adultos | activo |
|---|---|---|---|---|---|---|---|---|---|
| colegio-rosario | chomba | Chomba piqué | Bordado | https://i.imgur.com/xxx.jpg | 4,6,8,10,12,14 | 18000 | 16,S,M,L,XL,XXL | 20000 | SI |

- `colegio`: el **id** del colegio al que pertenece.
- Talles separados por coma. Si un producto tiene un solo precio, poné todos los talles en una columna y dejá la otra vacía.
- Fotos: **siempre URL de Imgur** (nada de pegar la imagen).
- Los precios los toma el servidor de la planilla al momento de pagar: nadie puede cambiar un precio desde el navegador.

**Pestaña Pedidos** — se llena sola. Columnas: N° Pedido, Fecha, ID Pago MP, Referencia, Estado, Nombre, Apellido, Teléfono, Email, Alumno / Curso, Colegio, Producto, Talle, Cantidad, Precio Unit., Subtotal, Total Pedido y una casilla **Entregado** para que vayas tildando. Para tenerlo en Excel: Archivo → Descargar → .xlsx.

## Paso 3 — Subir a GitHub y Vercel

1. En GitHub (usuario rastexfunes-web) creá un repositorio nuevo, por ejemplo `raster-tienda`, y subí **todo el contenido** del ZIP (carpetas `api`, `lib`, `public` y los archivos `package.json`, `vercel.json`).
2. En Vercel: **Add New → Project** → importá `raster-tienda` → Deploy.
3. En el proyecto: **Settings → Environment Variables**, cargá estas 3 y después **Redeploy**:

| Variable | Valor |
|---|---|
| `MP_ACCESS_TOKEN` | Access Token **de producción** de la cuenta de Mercado Pago que va a cobrar (empieza con `APP_USR-`) |
| `SHEETS_URL` | La URL `/exec` del Paso 1 |
| `SHEETS_SECRET` | La misma clave que pusiste en `CLAVE` del Apps Script |
| `ADMIN_PASSWORD` | La contraseña del panel de administración. Usá una larga y que no uses en otro lado. Para cambiarla, la cambiás acá y hacés Redeploy |

4. (Opcional) Dominio propio: Settings → Domains. Si lo ponés, agregá también `SITE_URL` = `https://tudominio.com.ar` (sin barra final).

> El Access Token **va solo en Vercel**, nunca en el código ni en GitHub.

## Panel de administración (fotos, precios, talles y colegios)

Entrá a **tusitio.com.ar/?admin** y poné la contraseña (`ADMIN_PASSWORD`). La sesión dura 12 horas o hasta que tocás **Salir**.

- **Productos y precios:** elegís el colegio, y en cada prenda podés subir o cambiar la foto (desde el celular podés sacarla en el momento), cambiar nombre, descripción, talles y precios, y ocultarla de la tienda sin borrarla. Con **+ Agregar producto** sumás una prenda nueva.
- **Colegios:** agregar colegios, cambiar nombre, subtítulo, color y logo, u ocultarlos.
- Después de cada cambio tocá **Guardar**. La tienda lo muestra en aproximadamente 1 minuto.
- Las fotos se achican solas antes de subir (no hace falta prepararlas) y se guardan en tu Drive, en la carpeta *RASTER Tienda - Fotos*. No borres esa carpeta ni sus fotos, porque la tienda las usa.
- Todo lo que cargás desde el panel queda escrito en la planilla, así que también podés seguir editando directo ahí si te resulta más cómodo.

> **Si ya tenías instalada una versión anterior del Apps Script:** pegá el código nuevo, ejecutá otra vez **prepararPlanilla** (para dar el permiso de Drive) y publicá: Implementar → Administrar implementaciones → editar (lápiz) → Versión: **Nueva versión**.

## Paso 4 — Prueba real

1. Cargá un producto de prueba a **$100** en la planilla.
2. Comprálo desde la página con otra cuenta / tarjeta.
3. Al volver tiene que decir "¡Pago aprobado!" y en 5–30 segundos aparecer la fila en *Pedidos*.
4. Si no aparece: en Vercel → proyecto → **Logs**, buscá `webhook`. Los errores comunes son `SHEETS_URL` mal copiada, la clave distinta entre Apps Script y Vercel, o el Apps Script implementado sin "Cualquier usuario".
5. Devolvé el pago de prueba desde Mercado Pago y borrá la fila.

## Archivos

- `public/index.html` — la página (colegios → productos → carrito → datos → Mercado Pago). Trae una melodía de bienvenida que suena al primer toque (los navegadores no permiten sonido antes), una vez por visita, con botón 🔊/🔇. Para usar un MP3 propio: subilo a `public/` (ej. `jingle.mp3`) y en el código poné `const MELODIA_URL = '/jingle.mp3';`
- `api/catalogo.js` — entrega colegios y productos de la planilla.
- `api/crear-pago.js` — valida el carrito, calcula precios con la planilla y crea el pago en Mercado Pago.
- `api/webhook.js` — Mercado Pago avisa acá; si el pago está aprobado escribe el pedido en la planilla.
- `api/admin.js` — panel de administración: verifica la contraseña y guarda colegios, productos y fotos.
- `lib/catalogo.js` — lectura de la planilla.
- `google-apps-script.gs` — código de la planilla.
