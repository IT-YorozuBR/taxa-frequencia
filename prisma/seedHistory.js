/**
 * Popula dados HISTÓRICOS fictícios (só pra visualizar os gráficos em homologação).
 * Uso: node prisma/seedHistory.js [dias=180]
 *
 * - Só cria registros que ainda NÃO existem (skipDuplicates) — nunca sobrescreve
 *   dado real/editado.
 * - Gera dias úteis (seg–sex) dos últimos N dias, até ontem.
 * - Faltas pseudo-aleatórias determinísticas (mesma saída a cada execução),
 *   com tendência/sazonalidade leve e um "surto" ocasional por setor.
 */
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

// [departmentKey, day, night, zero] — mesmo baseline do seed.js
const BASELINE = [
  ['adm', 3, 0, 0], ['rh', 4, 0, 0], ['fin', 6, 0, 0], ['ti', 3, 0, 0], ['sst', 2, 1, 0],
  ['log', 12, 2, 0], ['comp', 3, 0, 0], ['com', 2, 0, 0],
  ['eng', 5, 0, 0], ['pint_int', 3, 2, 2],
  ['manut', 8, 4, 2], ['qual', 14, 4, 1],
  ['prensa', 23, 19, 11], ['cald', 4, 0, 0], ['ferr', 4, 3, 1],
  ['mont', 97, 61, 9], ['pint', 14, 7, 0], ['pick', 15, 9, 3],
]

// PRNG determinístico (mulberry32)
function rng(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Quantas pessoas faltam dado quadro e probabilidade média por pessoa
function draw(rand, quadro, p) {
  let n = 0
  for (let i = 0; i < quadro; i++) if (rand() < p) n++
  return n
}

async function main() {
  const days = parseInt(process.argv[2] ?? '180', 10)
  const rand = rng(20261126)
  const rows = []

  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)

  for (let back = days; back >= 1; back--) {
    const d = new Date(today)
    d.setUTCDate(d.getUTCDate() - back)
    const dow = d.getUTCDay()
    if (dow === 0 || dow === 6) continue

    // sazonalidade: mais faltas às segundas/sextas e uma onda lenta (~60 dias)
    const dowBoost = dow === 1 ? 1.4 : dow === 5 ? 1.25 : 1
    const wave = 1 + 0.5 * Math.sin((back / 60) * Math.PI * 2)

    for (const [key, dayQ, nightQ, zeroQ] of BASELINE) {
      // "surto" ocasional por setor/dia
      const outbreak = rand() < 0.015 ? 3 : 1
      for (const [shift, quadro] of [['day', dayQ], ['night', nightQ], ['zero', zeroQ]]) {
        if (quadro === 0) continue
        const k = dowBoost * wave * outbreak
        rows.push({
          date: d,
          departmentKey: key,
          shift,
          quadro,
          plannedAbsence: draw(rand, quadro, 0.025 * k),
          unplannedAbsence: draw(rand, quadro, 0.02 * k),
          indeterminateAbsence: draw(rand, quadro, 0.012 * k),
        })
      }
    }
  }

  let created = 0
  for (let i = 0; i < rows.length; i += 1000) {
    const r = await prisma.dailyAttendance.createMany({ data: rows.slice(i, i + 1000), skipDuplicates: true })
    created += r.count
  }
  // Registros antigos já existentes com TODAS as faltas zeradas (típico de cópia
  // automática / carry-forward) recebem as faltas fictícias geradas acima.
  // Registros com qualquer falta preenchida e o dia de hoje não são tocados.
  let filled = 0
  const byKey = new Map(rows.map(r => [`${r.date.toISOString().slice(0, 10)}|${r.departmentKey}|${r.shift}`, r]))
  const zeros = await prisma.dailyAttendance.findMany({
    where: { date: { lt: today }, plannedAbsence: 0, unplannedAbsence: 0, indeterminateAbsence: 0 },
  })
  for (const z of zeros) {
    const g = byKey.get(`${z.date.toISOString().slice(0, 10)}|${z.departmentKey}|${z.shift}`)
    if (!g || z.quadro !== g.quadro) continue
    if (!g.plannedAbsence && !g.unplannedAbsence && !g.indeterminateAbsence) continue
    await prisma.dailyAttendance.update({
      where: { id: z.id },
      data: { plannedAbsence: g.plannedAbsence, unplannedAbsence: g.unplannedAbsence, indeterminateAbsence: g.indeterminateAbsence },
    })
    filled++
  }
  console.log(`Preenchidas faltas em ${filled} registros existentes zerados.`)

  console.log(`Gerados ${rows.length} registros candidatos, ${created} criados (${rows.length - created} já existiam).`)
}

main().catch(e => { console.error(e); process.exit(1) }).finally(() => prisma.$disconnect())
