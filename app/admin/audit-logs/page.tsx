'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import AttendanceTable, { AttendanceField } from '@/components/AttendanceTable'
import { SHIFTS, Shift } from '@/lib/structure'
import { deptLabel } from '@/lib/labels'
import { DeptShiftData, buildMixedDeptShiftData, getPrevDayStr, toLocalDateStr } from '@/lib/utils'

type AuditAction =
  | 'attendance.update'
  | 'user.create'
  | 'user.delete'
  | 'user.password_reset'
  | 'user.group_change'
  | 'user.change_password'

interface AuditLogEntry {
  id: string
  createdAt: string
  userId: string | null
  username: string
  action: AuditAction
  target: string
  details: Record<string, unknown> | null
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  'attendance.update': { label: 'Frequência editada', color: 'bg-blue-100 text-blue-700' },
  'user.create': { label: 'Usuário criado', color: 'bg-green-100 text-green-700' },
  'user.delete': { label: 'Usuário excluído', color: 'bg-red-100 text-red-700' },
  'user.password_reset': { label: 'Senha redefinida (admin)', color: 'bg-amber-100 text-amber-700' },
  'user.group_change': { label: 'Grupo alterado', color: 'bg-purple-100 text-purple-700' },
  'user.change_password': { label: 'Senha alterada (própria)', color: 'bg-gray-100 text-gray-600' },
}

const FIELD_LABELS: Record<string, string> = {
  quadro: 'Quadro',
  plannedAbsence: 'Aus. plan.',
  unplannedAbsence: 'Falta s/a',
  indeterminateAbsence: 'Diversos',
}

interface CellRef {
  deptKey: string
  shift: Shift
  field: AttendanceField
}

const noop = () => {}

function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  })
}

function fmtDay(ds: string) {
  const [y, m, d] = ds.split('-')
  return `${d}/${m}/${y}`
}

// Popup com o histórico de um campo (setor + turno + coluna) do quadro.
function CellHistoryModal({ cell, onClose }: { cell: CellRef; onClose: () => void }) {
  const [entries, setEntries] = useState<AuditLogEntry[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams({ departmentKey: cell.deptKey, shift: cell.shift, limit: '1000' })
    fetch(`/api/admin/audit-logs?${params.toString()}`, { cache: 'no-store' })
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then(data => setEntries(data.items))
      .catch(() => setError(true))
  }, [cell])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Só entram as alterações que de fato mexeram no campo clicado.
  const changes = (entries ?? [])
    .map(log => {
      const d = log.details as any
      const from: number | null = d?.before ? d.before[cell.field] ?? 0 : null
      const to: number = d?.after?.[cell.field] ?? 0
      return { log, from, to, day: d?.date as string | undefined }
    })
    .filter(c => (c.from === null ? c.to !== 0 : c.from !== c.to))

  const shiftMeta = SHIFTS.find(s => s.key === cell.shift)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[85vh] flex flex-col"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-start justify-between gap-4 p-5 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-bold text-blue-900">Histórico de alterações</h2>
            <p className="text-sm text-gray-600 mt-0.5">
              {deptLabel(cell.deptKey)} · {shiftMeta?.label} · <strong>{FIELD_LABELS[cell.field]}</strong>
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl leading-none" aria-label="Fechar">×</button>
        </div>

        <div className="p-5 overflow-y-auto">
          {error ? (
            <p className="text-sm text-red-600">Não foi possível carregar o histórico.</p>
          ) : entries === null ? (
            <p className="text-sm text-gray-400">Carregando…</p>
          ) : changes.length === 0 ? (
            <p className="text-sm text-gray-400">Nenhuma alteração registrada neste campo.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-3 font-medium">Quando</th>
                  <th className="py-2 pr-3 font-medium">Quem</th>
                  <th className="py-2 pr-3 font-medium">Dia do registro</th>
                  <th className="py-2 font-medium text-right">Alteração</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {changes.map(({ log, from, to, day }) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-mono text-xs text-gray-500 whitespace-nowrap">{fmtDateTime(log.createdAt)}</td>
                    <td className="py-2 pr-3 font-medium text-gray-800">{log.username}</td>
                    <td className="py-2 pr-3 text-gray-600 whitespace-nowrap">{day ? fmtDay(day) : '—'}</td>
                    <td className="py-2 text-right whitespace-nowrap">
                      {from === null ? (
                        <span className="text-gray-500">novo → <strong>{to}</strong></span>
                      ) : (
                        <span><span className="text-red-600">{from}</span> → <strong className="text-green-700">{to}</strong></span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

function summarizeDetails(log: AuditLogEntry): string {
  const d = log.details as any
  if (!d) return '—'

  if (log.action === 'attendance.update') {
    if (!d.before) {
      const parts = Object.entries(FIELD_LABELS)
        .filter(([k]) => (d.after?.[k] ?? 0) !== 0)
        .map(([k, label]) => `${label}=${d.after[k]}`)
      return parts.length ? `Novo registro — ${parts.join(', ')}` : 'Novo registro'
    }
    const changes = Object.entries(FIELD_LABELS)
      .filter(([k]) => d.before[k] !== d.after[k])
      .map(([k, label]) => `${label} ${d.before[k]}→${d.after[k]}`)
    return changes.length ? changes.join(', ') : 'Sem alteração de valores'
  }

  if (log.action === 'user.create' || log.action === 'user.delete') {
    return `papel: ${d.role === 'admin' ? 'Administrador' : 'Usuário'}`
  }

  return '—'
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)

  const [actionFilter, setActionFilter] = useState('')
  const [usernameFilter, setUsernameFilter] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // Quadro principal (somente leitura) + célula aberta no popup de histórico
  const [boardDate, setBoardDate] = useState(toLocalDateStr(new Date()))
  const [board, setBoard] = useState<DeptShiftData>({})
  const [boardError, setBoardError] = useState(false)
  const [selectedCell, setSelectedCell] = useState<CellRef | null>(null)

  useEffect(() => {
    let outdated = false
    setBoardError(false)
    const prev = getPrevDayStr(boardDate)
    Promise.all([
      fetch(`/api/attendance?date=${boardDate}`, { cache: 'no-store' }),
      fetch(`/api/attendance?date=${prev}`, { cache: 'no-store' }),
    ])
      .then(async ([cur, prv]) => {
        if (!cur.ok || !prv.ok) throw new Error('http')
        const [curRecs, prvRecs] = await Promise.all([cur.json(), prv.json()])
        if (!outdated) setBoard(buildMixedDeptShiftData(curRecs, prvRecs))
      })
      .catch(() => { if (!outdated) setBoardError(true) })
    return () => { outdated = true }
  }, [boardDate])

  const fetchLogs = useCallback(async (opts: { reset: boolean; cursor?: string | null }) => {
    if (opts.reset) setLoading(true)
    else setLoadingMore(true)

    const params = new URLSearchParams({ limit: '50' })
    if (opts.cursor) params.set('cursor', opts.cursor)
    if (actionFilter) params.set('action', actionFilter)
    if (usernameFilter) params.set('username', usernameFilter)

    const res = await fetch(`/api/admin/audit-logs?${params.toString()}`)
    const data = await res.json()

    setLogs(prev => (opts.reset ? data.items : [...prev, ...data.items]))
    setNextCursor(data.nextCursor)
    setLoading(false)
    setLoadingMore(false)
  }, [actionFilter, usernameFilter])

  useEffect(() => { fetchLogs({ reset: true }) }, [fetchLogs])

  return (
    <main className="p-4 md:p-8 max-w-[1400px] mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-blue-900">Logs de Auditoria / 監査ログ</h1>
          <p className="text-gray-500 text-sm mt-1">Histórico de todas as alterações feitas no sistema</p>
        </div>
        <Link href="/admin" className="text-sm text-blue-700 hover:text-blue-900 font-medium">
          ← Voltar para Administração
        </Link>
      </div>

      {/* ── Quadro principal ── */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-800">Quadro principal</h2>
            <p className="text-sm text-gray-500">Clique em um valor para ver o histórico de alterações daquele campo.</p>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Data</label>
            <input
              type="date"
              value={boardDate}
              onChange={e => e.target.value && setBoardDate(e.target.value)}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        {boardError && <p className="text-sm text-red-600">Não foi possível carregar o quadro.</p>}
        <AttendanceTable
          data={board}
          date={boardDate}
          prevDate={getPrevDayStr(boardDate)}
          readOnly
          onCellChange={noop}
          onCellClick={(deptKey, shift, field) => setSelectedCell({ deptKey, shift, field })}
        />
      </div>

      <h2 className="text-lg font-semibold text-gray-800 pt-2">Todas as alterações</h2>

      {/* ── Filters ── */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Tipo de ação</label>
          <select
            value={actionFilter}
            onChange={e => setActionFilter(e.target.value)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">Todas</option>
            {Object.entries(ACTION_LABELS).map(([value, { label }]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Usuário</label>
          <input
            type="text"
            value={usernameFilter}
            onChange={e => setUsernameFilter(e.target.value)}
            placeholder="Filtrar por usuário…"
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* ── Log list ── */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        {loading ? (
          <p className="text-sm text-gray-400">Carregando…</p>
        ) : logs.length === 0 ? (
          <p className="text-sm text-gray-400">Nenhum registro encontrado</p>
        ) : (
          <>
            <ul className="divide-y divide-gray-100">
              {logs.map(log => {
                const meta = ACTION_LABELS[log.action] ?? { label: log.action, color: 'bg-gray-100 text-gray-600' }
                const isExpanded = expandedId === log.id
                return (
                  <li key={log.id} className="py-3">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : log.id)}
                      className="w-full text-left flex flex-wrap items-center gap-3"
                    >
                      <span className="text-xs text-gray-400 font-mono whitespace-nowrap">{fmtDateTime(log.createdAt)}</span>
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${meta.color}`}>
                        {meta.label}
                      </span>
                      <span className="text-sm font-medium text-gray-800">{log.username}</span>
                      <span className="text-sm text-gray-500">→</span>
                      <span className="text-sm text-gray-700 font-mono">{log.target}</span>
                      <span className="text-xs text-gray-400 ml-auto">{summarizeDetails(log)}</span>
                    </button>
                    {isExpanded && log.details && (
                      <pre className="mt-2 bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs overflow-x-auto">
                        {JSON.stringify(log.details, null, 2)}
                      </pre>
                    )}
                  </li>
                )
              })}
            </ul>

            {nextCursor && (
              <div className="text-center mt-4">
                <button
                  onClick={() => fetchLogs({ reset: false, cursor: nextCursor })}
                  disabled={loadingMore}
                  className="text-sm text-blue-700 hover:text-blue-900 font-medium disabled:opacity-60"
                >
                  {loadingMore ? 'Carregando…' : 'Carregar mais'}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {selectedCell && <CellHistoryModal cell={selectedCell} onClose={() => setSelectedCell(null)} />}
    </main>
  )
}
