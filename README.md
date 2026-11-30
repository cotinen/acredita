# 🐟 Acredita Montt

**Control de documentos para empresas contratistas de la salmonicultura.**

Las contratistas deben mantener al día los documentos de cada trabajador (exámenes, cursos, licencias, contratos, certificados) para poder entrar a faena. Acredita Montt los guarda ordenados, avisa por WhatsApp antes de que venzan y arma la carpeta lista para enviar a la empresa mandante.

| Qué | Dónde |
| --- | --- |
| Base de datos | **Google Sheets** (la planilla donde instalas el sistema) |
| Archivos de los documentos | **Google Drive** (carpeta `Acredita Montt - Documentos`) |
| Avisos de vencimiento | **WhatsApp** (TextMeBot, Meta Cloud API o CallMeBot) + correo de respaldo |
| Panel | Aplicación web de Google Apps Script (funciona en computador y celular) |

> **Los datos siempre quedan en tu Google Sheet y tu Google Drive.** Este repositorio solo guarda el código: no contiene datos de trabajadores, documentos ni claves.

---

## Funciones

- **Trabajadores y empresas**: ficha de cada trabajador (RUT, cargo, empresa, WhatsApp) y de cada empresa contratista.
- **Documentos**: se suben desde el panel (PDF o foto) a una carpeta por trabajador en Drive. La fecha de vencimiento se sugiere según la vigencia habitual del documento. Al renovar, el anterior pasa a la carpeta `Historial`.
- **Avisos por WhatsApp**: por defecto a los **30 y 7 días** antes del vencimiento (campo configurable, por ejemplo `45,15,3`) y uno más si vence. Cada tipo de documento puede tener días propios. Cada persona recibe un solo mensaje con todos sus documentos y cada aviso se envía una sola vez.
- **Matriz de cumplimiento**: trabajadores × documentos exigidos por cada mandante, con colores (vigente, por vencer, vencido, falta).
- **Carpeta para el mandante**: copia solo los documentos vigentes que exige el mandante, agrega un resumen en PDF y un ZIP listo para enviar, e informa lo que falta.
- **20 tipos de documento precargados** del rubro: examen ocupacional, IRL/ODI, EPP, curso OMI, matrícula DIRECTEMAR, licencia de conducir, F30, F30-1, mutualidad y otros.

---

## Archivos del repositorio

| Archivo | Para qué sirve |
| --- | --- |
| `Codigo.gs` | Motor del sistema: crea las hojas, guarda en Sheets, sube a Drive, envía los WhatsApp y arma las carpetas. |
| `Index.html` | Panel web (pestañas Panel, Trabajadores, Documentos, Carpeta mandante, Empresas y mandantes, Configuración). |
| `appsscript.json` | Configuración del proyecto Apps Script (zona horaria de Chile, panel web privado). |
| `portal.html` | Página de inicio del sitio en Hostinger: muestra el panel de Google dentro de tu dominio. |
| `.htaccess` | Configuración de Hostinger (página de inicio y archivos protegidos). |
| `.clasp.json.ejemplo` | Solo si usas `clasp` para subir el código desde el computador (opcional). |

---

## Instalación (sin programar)

### 1. Crear la planilla y pegar el código

1. Crea una hoja en blanco en [Google Sheets](https://sheets.google.com) llamada **Acredita Montt**.
2. Menú **Extensiones → Apps Script**.
3. En el archivo `Código.gs` borra todo y pega el contenido de **`Codigo.gs`**.
4. Junto a **Archivos** presiona **+ → HTML**, ponle de nombre **`Index`** (sin `.html`) y pega el contenido de **`Index.html`**.
5. Guarda (Ctrl + S).

### 2. Instalar

1. Vuelve a la planilla y recárgala (F5). Aparece el menú **🐟 Acredita Montt**.
2. **🐟 Acredita Montt → 1) Instalar / reparar sistema**.
3. Acepta los permisos (si aparece "Google no verificó esta app": **Configuración avanzada → Ir a Acredita Montt → Permitir**).

Se crean automáticamente las hojas `Trabajadores`, `Documentos`, `Empresas`, `TiposDocumento`, `Mandantes`, `Alertas`, `Envios` y `Config`, la carpeta en Drive y el aviso diario.

### 3. Publicar el panel web

1. En Apps Script: **Implementar → Nueva implementación → ⚙️ → Aplicación web**.
2. Ejecutar como: **Yo** · Quién tiene acceso: **Solo yo**.
3. **Implementar** y guarda la URL en favoritos.

Para actualizar el código más adelante sin cambiar la URL: **Implementar → Gestionar implementaciones → ✏️ → Nueva versión → Implementar**.

### 4. Configurar WhatsApp

En el panel, pestaña **⚙️ Configuración**:

| Servicio | Cuándo usarlo | Qué necesitas |
| --- | --- | --- |
| **TextMeBot** (por defecto) | Envía desde tu propio WhatsApp a cualquier número | ApiKey de [textmebot.com](https://textmebot.com/) |
| **Meta Cloud API** | Vía oficial para empresas | Phone number ID, token permanente y plantilla `aviso_vencimiento` aprobada con 2 variables: `{{1}}` nombre y `{{2}}` detalle |
| **CallMeBot** | Gratis, uso personal | ApiKey de cada número que recibe avisos |

Luego presiona **Guardar** y **Enviar WhatsApp de prueba**.

---

## Publicar en Hostinger (portal)

El sitio de Hostinger está conectado a este repositorio (rama `main`) y se actualiza solo con cada cambio.

- `portal.html` es la página de inicio del sitio: muestra el panel de Google Apps Script a pantalla completa dentro de tu dominio, con un botón flotante **↗ Pantalla completa**.
- `.htaccess` define `portal.html` como inicio y bloquea la descarga de `Codigo.gs`, `Index.html`, `appsscript.json` y el README.
- `Index.html` **no funciona abierto directamente en Hostinger** (da el error *google is not defined*): solo funciona dentro de Apps Script.
- Si publicas el panel con otra URL, cámbiala en `portal.html`, en la línea `PANEL_URL`.

Los datos **siguen guardándose en Google Sheets y Google Drive**; Hostinger solo muestra el panel.

---

## Estructura de la base de datos (Google Sheets)

| Hoja | Contenido |
| --- | --- |
| `Trabajadores` | ID, RUT, nombre, cargo, empresa, WhatsApp, activo, carpeta en Drive |
| `Documentos` | Titular, tipo, fechas de emisión y vencimiento, días restantes, estado (con colores), link al archivo, vigente |
| `Empresas` | Contratistas y su encargado de acreditación |
| `TiposDocumento` | Documentos controlados, ámbito (trabajador/empresa), vigencia sugerida, días de aviso propios |
| `Mandantes` | Empresas mandantes y documentos que exige cada una |
| `Alertas` | Registro de cada aviso enviado y su resultado |
| `Envios` | Registro de cada carpeta armada para un mandante |
| `Config` | Opciones del sistema (días de aviso, hora, servicio de WhatsApp, etc.) |

No cambies los nombres de las hojas ni los títulos de las columnas. Si algo se desordena, usa **Instalar / reparar sistema**: repone lo que falta sin borrar datos.

---

## Seguridad

- Las claves de WhatsApp (token de Meta y ApiKey de TextMeBot) se guardan en las **Propiedades del script**, no en la planilla ni en este repositorio.
- El panel se publica como **Solo yo** por defecto. Para un equipo: *Ejecutar como: usuario que accede* + compartir la planilla y la carpeta de Drive solo con quienes corresponda.
- Al eliminar un documento, el archivo va a la papelera de Drive (recuperable por 30 días).

---

## Opcional: subir el código con clasp

```bash
npm install -g @google/clasp
clasp login
cp .clasp.json.ejemplo .clasp.json   # y pega el ID del proyecto (Apps Script → Configuración del proyecto)
clasp push
```

---

Versión 1.0 · Hecho para contratistas de la salmonicultura del sur de Chile.
