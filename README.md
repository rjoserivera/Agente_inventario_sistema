# Sistema de Inventario IA - Guía de Instalación y Arquitectura

Este repositorio contiene la aplicación de Sistema de Inventario con Inteligencia Artificial (IA) integrada. La plataforma permite la gestión de inventario, punto de venta (POS), configuración de precios e importación inteligente de facturas utilizando modelos de visión de Google Gemini.

## 🚀 Tecnologías Utilizadas
- **Frontend / Backend:** [Next.js 16](https://nextjs.org/) (App Router)
- **Base de Datos:** [Supabase](https://supabase.com/) (PostgreSQL)
- **Inteligencia Artificial:** [Vercel AI SDK](https://sdk.vercel.ai/) conectado a Google Gemini (`gemini-2.5-flash`)
- **Estilos:** [Tailwind CSS](https://tailwindcss.com/)
- **Procesamiento de Archivos:** `xlsx` para lectura y generación de reportes en Excel.

---

## 🛠️ 1. Configuración de Base de Datos (Supabase)

Toda la persistencia de datos (productos, movimientos, ventas, configuración y logs) vive en Supabase.

### Script Maestro SQL
Para levantar la base de datos desde cero, debes abrir el **SQL Editor** en tu panel de Supabase y ejecutar el siguiente script. **Nota Importante:** El script desactiva el RLS (Row Level Security) para permitir que el frontend con la clave `anon` pueda operar sin requerir inicio de sesión de usuario (autenticación).

```sql
-- 1. Tabla de productos
CREATE TABLE IF NOT EXISTS productos (
  id           SERIAL PRIMARY KEY,
  nombre       VARCHAR(200) NOT NULL UNIQUE,
  stock        INT NOT NULL DEFAULT 0,
  stock_minimo INT NOT NULL DEFAULT 5,
  unidad       TEXT DEFAULT 'piezas',
  precio       NUMERIC,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Tabla de movimientos de stock
CREATE TABLE IF NOT EXISTS movimientos (
  id           SERIAL PRIMARY KEY,
  producto_id  INT NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  tipo         TEXT CHECK (tipo IN ('entrada', 'salida')) NOT NULL,
  cantidad     INT NOT NULL,
  fecha        TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Tabla de configuración (IVA)
CREATE TABLE IF NOT EXISTS configuracion (
  id integer primary key default 1,
  iva_porcentaje numeric default 19
);
INSERT INTO configuracion (id, iva_porcentaje) VALUES (1, 19) ON CONFLICT DO NOTHING;

-- 4. Tablas para Punto de Venta (POS)
CREATE TABLE IF NOT EXISTS ventas (
  id uuid primary key default gen_random_uuid(),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  total_neto numeric not null,
  iva numeric not null,
  total_bruto numeric not null
);

CREATE TABLE IF NOT EXISTS ventas_items (
  id uuid primary key default gen_random_uuid(),
  venta_id uuid references ventas(id) on delete cascade not null,
  producto_id int references productos(id) not null,
  cantidad numeric not null,
  precio_unitario numeric not null,
  subtotal numeric not null
);

-- 5. Tabla de logs del sistema
CREATE TABLE IF NOT EXISTS logs (
  id       SERIAL PRIMARY KEY,
  mensaje  TEXT NOT NULL,
  nivel    TEXT CHECK (nivel IN ('info', 'warn', 'error')) NOT NULL DEFAULT 'info',
  fecha    TIMESTAMPTZ DEFAULT NOW()
);

-- 🔓 DESHABILITAR RLS PARA PERMITIR ACCESO ANÓNIMO DESDE EL FRONTEND
ALTER TABLE productos     DISABLE ROW LEVEL SECURITY;
ALTER TABLE movimientos   DISABLE ROW LEVEL SECURITY;
ALTER TABLE logs          DISABLE ROW LEVEL SECURITY;
ALTER TABLE configuracion DISABLE ROW LEVEL SECURITY;
ALTER TABLE ventas        DISABLE ROW LEVEL SECURITY;
ALTER TABLE ventas_items  DISABLE ROW LEVEL SECURITY;
```

---

## 🔑 2. Variables de Entorno

En la raíz de tu proyecto, asegúrate de tener un archivo `.env.local` con las siguientes credenciales:

```env
# Conexión a Supabase (Encuéntralo en Project Settings -> API)
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu_clave_anon_aqui

# API Key de Google Gemini (Desde Google AI Studio)
GOOGLE_GENERATIVE_AI_API_KEY=tu_clave_gemini_aqui
```

---

## 🧠 3. Lógica del Agente de IA (Gemini Vision)

El núcleo inteligente del sistema reside en `app/api/facturas/analizar/route.js`.
Utilizamos `gemini-2.5-flash` porque es rápido, soporta modalidad visual (imágenes) y tiene una generosa capa gratuita.

### El "Cerebro" (Prompting y Reglas de Negocio)
Para que el agente se comporte de manera autónoma y deduzca cómo se debe medir y vender un producto sin necesidad de intervención humana, le inyectamos las siguientes reglas estrictas en el código:

```javascript
// Fragmento de app/api/facturas/analizar/route.js
const { object: datosFactura } = await generateObject({
  model: gemini('gemini-2.5-flash'),
  schema: esquemaFactura,
  messages: [
    {
      role: 'user',
      content: [
        { type: 'image', image: Buffer.from(bytes), mimeType },
        {
          type: 'text',
          text: `Eres un experto en lectura de facturas y documentos comerciales.
Analiza esta imagen de factura y extrae TODOS los productos que aparecen.
Para cada producto identifica:
- El nombre completo del producto
- La cantidad (número de unidades, kg, litros, etc.)
- El precio unitario si está visible
- La unidad de medida. IMPORTANTE: Debes deducir la unidad ('kg', 'litros', 'piezas' o 'metros') basándote en la naturaleza comercial del producto:
  1. Frutas y verduras (tomates, cebollas, etc.) se venden por 'kg', excepto la lechuga que es 'piezas'.
  2. Fiambrería (queso gouda, jamón, etc.) se vende por 'kg' (no uses láminas ni gramos, usa kg).
  3. Panadería (marraquetas, pan) se vende por 'kg'.
  4. Productos envasados (paquetes de arroz, fideos, sal, tarros de palmito, mayonesa, mostaza) se venden por 'piezas' (unidades), sin importar si el envase dice "1kg".`
        }
      ]
    }
  ]
})
```
*Este prompt asegura que productos a granel como marraquetas o quesos sean forzados a `kg`, eliminando el esfuerzo manual del operario.*

---

## 💻 4. Flujo de Trabajo y Módulos de la App

La aplicación está construida de forma modular en `components/InventarioApp.jsx`:

1. **Dashboard:** Tarjetas con resumen en tiempo real del inventario total, productos críticos y logs.
2. **Punto de Venta (POS):** 
   - Archivo: `components/VentasPanel.jsx`
   - Función: Buscador de productos con autocompletado. Agrega items a un carrito, calcula el Subtotal, el IVA y el Bruto, y al "Completar Venta", registra la salida en la DB restando stock automáticamente.
3. **Productos:** Lista general con opción de búsqueda, edición rápida y carga masiva por Excel.
4. **Facturas IA:** 
   - Archivo: `components/FacturasPanel.jsx`
   - Función: Permite arrastrar imágenes (JPG/PNG). La envía a Gemini, Gemini devuelve los productos con unidades pre-deducidas. El usuario verifica (o ajusta) en una tabla read-only tras confirmar, registrando el ingreso y actualizando precios.
5. **Precios e IVA:** 
   - Archivo: `components/ConfiguracionPanel.jsx`
   - Función: Tabla de edición rápida estilo "Excel" para modificar el precio de cualquier producto sin abrir modales. Permite definir la tasa global de IVA (ej. 19%).
6. **Cierre Turno:** 
   - Archivo: `components/CierreTurnoPanel.jsx`
   - Función: Consolida las ventas hechas en el día en base a `created_at`. Muestra el flujo de caja e imprime un archivo `.xlsx` de resumen contable.

---

## 📦 5. Cómo Desplegar (Vercel)

El proyecto está diseñado para funcionar nativamente en Vercel.

1. Instala la CLI de Vercel (si no la tienes): `npm i -g vercel`
2. Posiciónate en la carpeta del proyecto: `cd inventario-sistema`
3. Ejecuta el comando de despliegue en producción:
   ```bash
   npx vercel --prod --yes
   ```
4. Asegúrate de copiar las mismas variables de tu `.env.local` en el panel de Vercel (Pestaña "Settings" -> "Environment Variables").

---

*Desarrollado y optimizado por tu IA de cabecera.* 🧠
