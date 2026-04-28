# 🤖 Tutorial Completo: Construyendo tu Sistema con Agentes de IA desde Cero

Este documento es una guía exhaustiva que detalla cada paso del proceso de construcción de nuestro Sistema de Inventario Inteligente. Está diseñado para que cualquier persona con conocimientos básicos de desarrollo web pueda replicarlo y adaptarlo para construir sus propios **Agentes de IA** (para clínicas, restaurantes, talleres, etc.).

---

## 🛠️ Paso 0: Requisitos Previos

Antes de escribir una sola línea de código, necesitas crear cuentas gratuitas en las plataformas que forman nuestro stack tecnológico:

1. **Node.js:** Instalado en tu computadora (para correr el entorno de desarrollo).
2. **[Vercel (y v0)](https://vercel.com/):** Para alojar la aplicación web y usar su generador de código de interfaz.
3. **[Supabase](https://supabase.com/):** Para tener una base de datos PostgreSQL en la nube gratuita.
4. **[Google AI Studio](https://aistudio.google.com/):** Para obtener tu API Key gratuita de Gemini (el "cerebro" de la IA).

---

## 🏗️ Paso 1: Inicializar el Proyecto Base (Next.js)

Todo comienza creando un proyecto de React con el framework **Next.js**. Abrimos la terminal en nuestra computadora y ejecutamos:

```bash
npx create-next-app@latest inventario-sistema
```

Al ejecutarlo, seleccionamos las opciones por defecto (usaremos **TypeScript o JavaScript**, **Tailwind CSS** para los estilos, y el **App Router**).

Una vez creado, entramos a la carpeta:
```bash
cd inventario-sistema
```

---

## 🎨 Paso 2: Generación de Interfaz con v0 (Vercel)

Para evitar perder horas diseñando CSS, usamos **v0**, la IA de Vercel especializada en frontend.

1. Entramos a [v0.dev](https://v0.dev/).
2. Escribimos un prompt detallado para nuestra UI. Ejemplo:
   > *"Crea un dashboard moderno para inventario. Debe tener un menú lateral. Necesita pestañas para: Dashboard, Punto de Venta, Productos, y Subir Factura con IA. Usa colores oscuros y azules."*
3. Una vez que v0 genera el código visual, nos da un comando en pantalla que copiamos en nuestra terminal, por ejemplo:
   ```bash
   npx v0 add dashboard-inventario
   ```
4. Esto descargará automáticamente el componente en la carpeta `components/`. Luego, simplemente vamos a nuestro archivo `app/page.js` y renderizamos ese componente para que sea nuestra pantalla principal.

---

## 🗄️ Paso 3: Configurar la Base de Datos (Supabase)

Supabase actúa como nuestro "disco duro" en la nube.

1. Ingresamos a Supabase y creamos un nuevo proyecto.
2. Vamos a la pestaña **SQL Editor** y pegamos el código para crear las tablas necesarias (productos, ventas, configuración, etc.).

**🔥 Detalle Crítico: Desactivar RLS**
Por defecto, Supabase bloquea la lectura/escritura a usuarios anónimos por motivos de seguridad (Row Level Security). Como nuestro sistema está en fase inicial y no tiene módulo de "Login", debemos ejecutar este comando en el SQL Editor para permitir que nuestro frontend pueda guardar datos libremente:

```sql
ALTER TABLE productos DISABLE ROW LEVEL SECURITY;
ALTER TABLE movimientos DISABLE ROW LEVEL SECURITY;
ALTER TABLE ventas DISABLE ROW LEVEL SECURITY;
-- (Repetir para todas las tablas creadas)
```

3. **Variables de Entorno:**
En Supabase, vamos a *Project Settings -> API*. Copiamos la `Project URL` y la `anon public key`.
En nuestro código, en la raíz del proyecto, creamos un archivo llamado `.env.local` y las pegamos:

```env
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu_clave_anon_aqui
```

Creamos un archivo `lib/supabase.js` para inicializar la conexión en todo el proyecto:
```javascript
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)
```

---

## 🧠 Paso 4: Creación del Agente de IA (Vercel AI SDK + Gemini)

Este es el paso más importante. Aquí le damos "ojos" e "inteligencia" a la aplicación.

1. **Instalación de Librerías:** 
Necesitamos el SDK de IA de Vercel y Zod (una librería para forzar a la IA a que nos devuelva un formato JSON perfecto).
```bash
npm install ai @ai-sdk/google zod
```

2. **Obtener API Key de Google:**
Desde Google AI Studio generamos la llave y la agregamos a nuestro `.env.local`:
```env
GOOGLE_GENERATIVE_AI_API_KEY=AIzaSyTuClaveAca...
```

3. **Crear la Ruta (Endpoint) de la IA:**
Creamos un archivo en `app/api/facturas/analizar/route.js`. Este archivo recibirá la imagen desde el frontend y se comunicará con Gemini.

**El Código Paso a Paso:**

```javascript
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { generateObject } from 'ai'
import { z } from 'zod'

// 1. Inicializamos Gemini con nuestra llave
const gemini = createGoogleGenerativeAI({
  apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
})

// 2. Definimos la estructura obligatoria de respuesta (El Molde JSON)
const esquemaFactura = z.object({
  productos: z.array(
    z.object({
      nombre: z.string(),
      cantidad: z.number(),
      precio_unitario: z.number().optional(),
      unidad: z.string() // Aquí guardaremos si es kilo, litro o pieza
    })
  )
})

export async function POST(req) {
  // 3. Recibir la imagen subida por el usuario
  const formData = await req.formData()
  const archivo = formData.get('factura')
  const bytes = await archivo.arrayBuffer()

  // 4. Invocar a Gemini (gemini-2.5-flash)
  const { object: datosFactura } = await generateObject({
    model: gemini('gemini-2.5-flash'), // Soporta visión
    schema: esquemaFactura,            // Lo obligamos a usar Zod
    messages: [
      {
        role: 'user',
        content: [
          // Le pasamos la imagen
          { type: 'image', image: Buffer.from(bytes), mimeType: archivo.type },
          // Le pasamos las instrucciones de negocio (EL PROMPT)
          {
            type: 'text',
            text: `Eres un experto leyendo facturas. Extrae los productos.
            IMPORTANTE - REGLAS DE UNIDADES DE MEDIDA:
            Debes deducir la unidad basándote en la naturaleza comercial del producto:
            1. Frutas y verduras van por 'kg'.
            2. Quesos y fiambrería van por 'kg' (nunca láminas o gramos).
            3. Panadería (marraquetas) van por 'kg'.
            4. Envasados (arroz, mayonesa, latas) van por 'piezas'.`
          }
        ]
      }
    ]
  })

  // 5. Devolver la respuesta al frontend
  return Response.json(datosFactura)
}
```

**La Magia del Prompt:** El `text` que le enviamos a la IA es vital. Al decirle explícitamente "si ves quesos, conviértelo a kg", evitamos tener que programar reglas complejas ("If producto incluye 'queso' entonces..."). **La IA hace el análisis lógico por nosotros.**

---

## ⚡ Paso 5: Conectar Front y Back

Ya tenemos nuestro Agente (Backend) y nuestra UI (Frontend). Ahora los unimos.
En nuestro componente `FacturasPanel.jsx`, creamos una función que se dispara cuando el usuario sube un archivo:

```javascript
const analizarFactura = async (archivoSeleccionado) => {
  // Mostramos un spinner de carga en pantalla
  setEstado('cargando')
  
  // Preparamos el archivo
  const formData = new FormData()
  formData.append('factura', archivoSeleccionado)

  // Llamamos a nuestro Agente IA
  const respuesta = await fetch('/api/facturas/analizar', {
    method: 'POST',
    body: formData
  })
  
  // Recibimos los datos perfectos y estructurados
  const datos = await respuesta.json()
  
  // Los guardamos en el estado para mostrarlos en una tabla
  setProductosExtraidos(datos.productos)
  setEstado('completado')
}
```
Con estos datos extraídos, el usuario solo tiene que dar un vistazo rápido a la tabla en pantalla, corregir algún precio si la IA leyó un número borroso, y presionar **"Guardar en Base de Datos"** (lo cual hace un insert directo a Supabase).

---

## 🚀 Paso 6: Despliegue en Vercel (Paso a Producción)

Una vez que todo funciona en nuestra computadora (`localhost`), es hora de subirlo a internet para que funcione desde cualquier celular o PC del local.

1. Abrimos la terminal en la carpeta de nuestro proyecto.
2. Ejecutamos el comando de despliegue de Vercel:
   ```bash
   npx vercel --prod --yes
   ```
   *(Si es primera vez, te pedirá loguearte con tu cuenta de Vercel o GitHub).*
3. Vercel empaquetará el código, detectará que es Next.js y subirá todo a la nube en menos de un minuto.

**⚠️ Último Paso Crítico:**
Vercel no conoce tus contraseñas de `.env.local` por seguridad. Debes ir a la página web de Vercel:
1. Selecciona tu proyecto.
2. Ve a **Settings -> Environment Variables**.
3. Pega ahí las 3 llaves: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, y `GOOGLE_GENERATIVE_AI_API_KEY`.
4. Dale a guardar, ¡y el sistema estará 100% operativo en línea!

---

### Conclusión
Entendiendo este flujo (**v0 para interfaz -> Supabase para datos -> Vercel AI SDK para el cerebro -> Vercel para Hosting**), tienes las herramientas para crear agentes de reservas, asistentes contables o bots de servicio al cliente. El secreto siempre estará en cómo redactes el **Prompt** para transferir tu conocimiento de negocio a la IA.
