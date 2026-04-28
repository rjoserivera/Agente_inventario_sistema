import { supabase } from '@/lib/supabase'

// Calcula similitud entre dos strings (algoritmo de Jaccard sobre bigramas)
function similitudBigramas(a, b) {
  const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
  const na = normalizar(a)
  const nb = normalizar(b)

  // Exacta o contiene
  if (na === nb) return 1
  if (na.includes(nb) || nb.includes(na)) return 0.85

  // Bigramas
  const bigramas = (s) => {
    const bg = new Set()
    for (let i = 0; i < s.length - 1; i++) bg.add(s.slice(i, i + 2))
    return bg
  }
  const ba = bigramas(na)
  const bb = bigramas(nb)
  const interseccion = [...ba].filter((x) => bb.has(x)).length
  const union = new Set([...ba, ...bb]).size
  return union === 0 ? 0 : interseccion / union
}

export async function POST(req) {
  try {
    const { items } = await req.json()
    // items: [{ nombre: string, cantidad?: number }]
    if (!items || !Array.isArray(items)) {
      return Response.json({ error: 'Se requiere un array de items' }, { status: 400 })
    }

    // Traemos todos los productos de Supabase
    const { data: productos, error } = await supabase
      .from('productos')
      .select('id, nombre, stock, stock_minimo')

    if (error) return Response.json({ error: error.message }, { status: 500 })

    // Para cada ítem externo buscamos las mejores coincidencias
    const resultados = items.map((item) => {
      const candidatos = productos
        .map((p) => ({
          id: p.id,
          nombre: p.nombre,
          stock: p.stock,
          stock_minimo: p.stock_minimo,
          similitud: similitudBigramas(item.nombre, p.nombre),
        }))
        .filter((c) => c.similitud > 0.3)
        .sort((a, b) => b.similitud - a.similitud)
        .slice(0, 3) // máx 3 candidatos por ítem

      return {
        input: item.nombre,
        cantidad: item.cantidad ?? null,
        match_exacto: candidatos[0]?.similitud >= 0.85 ? candidatos[0] : null,
        candidatos,
        requiere_confirmacion: candidatos.length > 0 && (candidatos[0]?.similitud < 0.85 || candidatos.length > 1),
        sin_coincidencia: candidatos.length === 0,
      }
    })

    return Response.json({ resultados })
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 })
  }
}
