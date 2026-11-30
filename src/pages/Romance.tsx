import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabaseClient'
import ConfirmDialog from '../components/ConfirmDialog'
import BookPdfButton from '../components/BookPdfButton'

export const ROMANCE_OWNER_EMAIL = 'omegasist1516@gmail.com'

export type Row = { id: string } & Record<string, string | number | null>
type SaveState = 'saved' | 'dirty' | 'saving' | 'error'
type TableName = string

export interface FieldDef {
  key: string
  label: string
  type: 'text' | 'textarea' | 'select' | 'number'
  rows?: number
  options?: string[]
  /** Opções com valor diferente do rótulo (ex.: ids). */
  choices?: { value: string; label: string }[]
  /** Grava '' como null (colunas uuid opcionais). */
  nullable?: boolean
  hint?: string
  half?: boolean
  /** Campo de escrita principal: aparece como uma página em branco. */
  page?: boolean
}

/** Área de escrita estilo folha de papel: fundo branco, fonte serifada maior, cresce com o texto. */
function PageTextarea({ id, value, onChange, focus = false }: { id: string; value: string; onChange: (v: string) => void; focus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  useEffect(() => {
    if (focus) ref.current?.focus()
  }, [focus])
  return (
    <div className={focus ? 'px-2 pb-28 pt-4 sm:px-6' : 'mt-2 rounded-lg bg-[#e9e6df] px-2 py-5 sm:px-6 sm:py-8'}>
      <textarea
        ref={ref}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck
        placeholder="Comece a escrever…"
        style={{ fontFamily: '"EB Garamond", Garamond, Georgia, serif', lineHeight: 1.7, minHeight: '70vh' }}
        className="mx-auto block w-full max-w-[780px] resize-none overflow-hidden rounded-sm bg-white px-6 py-10 text-[22px] text-[#1c1c1c] shadow-[0_2px_14px_rgba(0,0,0,0.35)] outline-none placeholder:text-[#1c1c1c]/30 sm:px-16 sm:py-14"
      />
    </div>
  )
}

const SAVE_LABEL: Record<SaveState, string> = {
  saved: 'Salvo',
  dirty: 'Alterações não salvas…',
  saving: 'Salvando…',
  error: 'Erro ao salvar — tentando de novo na próxima alteração',
}

const inputClass =
  'mt-1 w-full rounded-xl border border-[#24457a] bg-[#0a1a33] px-4 py-3 text-sm text-paper outline-none placeholder:text-paper/35 focus:border-gold'

const NOVEL_FIELDS: FieldDef[] = [
  { key: 'title', label: 'Título', type: 'text', half: true },
  { key: 'subtitle', label: 'Subtítulo', type: 'text', half: true },
  { key: 'author', label: 'Autor', type: 'text', half: true },
  { key: 'setting', label: 'Ambiente (lugar e época)', type: 'text', half: true },
  { key: 'logline', label: 'Resumo em uma frase', type: 'textarea', rows: 2 },
  { key: 'synopsis', label: 'Premissa / sinopse', type: 'textarea', rows: 8 },
  { key: 'notes', label: 'Anotações gerais', type: 'textarea', rows: 5 },
]

const CHAPTER_STATUS = ['ideia', 'esboço', 'escrito', 'revisado', 'final']

const CHAPTER_FIELDS: FieldDef[] = [
  { key: 'number', label: 'Nº', type: 'number', half: true },
  { key: 'status', label: 'Situação', type: 'select', options: CHAPTER_STATUS, half: true },
  { key: 'title', label: 'Título', type: 'text' },
  { key: 'synopsis', label: 'Sinopse', type: 'textarea', rows: 3 },
  { key: 'content', label: 'Texto do capítulo', type: 'textarea', rows: 24, page: true },
  { key: 'notes', label: 'Anotações', type: 'textarea', rows: 3 },
]

const CHARACTER_FIELDS: FieldDef[] = [
  { key: 'name', label: 'Nome', type: 'text', half: true },
  { key: 'kind', label: 'Tipo', type: 'select', options: ['humano', 'cachorro', 'outro animal', 'outro'], half: true },
  { key: 'breed', label: 'Raça / espécie', type: 'text', half: true },
  { key: 'age', label: 'Idade', type: 'text', half: true },
  { key: 'role', label: 'Papel na história', type: 'text' },
  { key: 'chapters', label: 'Aparece nos capítulos', type: 'text', hint: 'Ex.: 1, 5, 11' },
  { key: 'description', label: 'Descrição', type: 'textarea', rows: 5 },
  { key: 'notes', label: 'Anotações', type: 'textarea', rows: 3 },
]

const NOTE_FIELDS: FieldDef[] = [
  { key: 'kind', label: 'Categoria', type: 'select', options: ['ideia', 'lugar', 'tema', 'linha do tempo', 'pesquisa', 'outro'], half: true },
  { key: 'title', label: 'Título', type: 'text', half: true },
  { key: 'body', label: 'Conteúdo', type: 'textarea', rows: 10 },
]

export interface RowEditorProps {
  table: TableName
  row: Row
  fields: FieldDef[]
  onSaved: (row: Row) => void
  onDelete?: (row: Row) => void
  deleteLabel?: string
}

// O pai usa key={row.id}; o estado é reiniciado ao trocar de item.
export function RowEditor({ table, row, fields, onSaved, onDelete, deleteLabel = 'Excluir' }: RowEditorProps) {
  const [values, setValues] = useState<Row>(row)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const latest = useRef<Row>(row)
  const dirty = useRef(false)
  const timer = useRef<number>()
  const mounted = useRef(true)

  async function save() {
    window.clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    if (mounted.current) setSaveState('saving')
    const { id, ...rest } = latest.current
    const fieldsToSave: Record<string, string | number | null> = { updated_at: new Date().toISOString() }
    for (const f of fields) {
      const v = rest[f.key] as string | number | null
      fieldsToSave[f.key] = f.nullable && v === '' ? null : v
    }
    const { error } = await supabase.from(table).update(fieldsToSave).eq('id', id)
    if (error) {
      dirty.current = true
      if (mounted.current) setSaveState('error')
      return
    }
    onSaved({ ...latest.current, ...fieldsToSave } as Row)
    if (mounted.current && !dirty.current) setSaveState('saved')
  }
  const saveRef = useRef(save)
  saveRef.current = save

  const pageField = fields.find((f) => f.page)
  const titleField = fields.find((f) => f.type === 'text')
  const [focus, setFocus] = useState(false)
  const [typing, setTyping] = useState(false)
  const [goal, setGoal] = useState(() => readNum('wr-goal', 500))
  const [today, setToday] = useState(() => readNum(todayKey(), 0))

  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFocus(false)
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [focus])

  function edit(key: string, value: string | number) {
    if (pageField && key === pageField.key) {
      const gained = wordCount(String(value)) - wordCount(String(latest.current[key] ?? ''))
      if (gained > 0) {
        const total = readNum(todayKey(), 0) + gained
        writeNum(todayKey(), total)
        setToday(total)
      }
    }
    latest.current = { ...latest.current, [key]: value }
    setValues(latest.current)
    dirty.current = true
    setSaveState('dirty')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void saveRef.current(), 800)
  }

  // Ao sair do editor, grava o que ainda estiver pendente.
  useEffect(() => {
    mounted.current = true
    const flush = () => {
      if (dirty.current) void saveRef.current()
    }
    window.addEventListener('beforeunload', flush)
    return () => {
      mounted.current = false
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [])

  const words = pageField ? wordCount(String(values[pageField.key] ?? '')) : 0
  const pct = Math.min(100, Math.round((today / goal) * 100))

  if (focus && pageField) {
    const pid = `${table}-${row.id}-${pageField.key}`
    return (
      <div
        className="fixed inset-0 z-50 overflow-y-auto bg-[#1f1b17] text-[#e9e1d3]"
        onKeyDown={() => setTyping(true)}
        onMouseMove={() => typing && setTyping(false)}
      >
        <div className={`sticky top-0 z-10 flex items-center justify-between gap-4 bg-[#1f1b17]/95 px-5 py-3 transition-opacity duration-500 ${typing ? 'opacity-0' : 'opacity-100'}`}>
          {titleField ? (
            <input
              value={String(values[titleField.key] ?? '')}
              onChange={(e) => edit(titleField.key, e.target.value)}
              placeholder="Título"
              style={{ fontFamily: '"EB Garamond", Garamond, Georgia, serif' }}
              className="min-w-0 flex-1 bg-transparent text-2xl text-[#e9e1d3] outline-none placeholder:text-[#e9e1d3]/30"
            />
          ) : (
            <span />
          )}
          <button onClick={() => setFocus(false)} className="shrink-0 rounded-full border border-[#e9e1d3]/30 px-4 py-1.5 text-sm hover:bg-white/10">
            Sair do foco (Esc)
          </button>
        </div>
        <PageTextarea id={pid} focus value={String(values[pageField.key] ?? '')} onChange={(v) => edit(pageField.key, v)} />
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e9e1d3]/10 bg-[#1f1b17]/95 px-5 py-3 text-xs text-[#e9e1d3]/70">
          <div className="mx-auto flex max-w-[780px] flex-wrap items-center justify-between gap-x-5 gap-y-1">
            <span>
              {words.toLocaleString('pt-BR')} palavras · ~{Math.max(1, Math.ceil(words / 250))} pág. · {Math.max(1, Math.ceil(words / 200))} min de leitura
            </span>
            <span className="flex items-center gap-2">
              Hoje: {today.toLocaleString('pt-BR')} /
              <input
                type="number"
                min={50}
                step={50}
                value={goal}
                onChange={(e) => {
                  const g = Math.max(50, Number(e.target.value) || 50)
                  setGoal(g)
                  writeNum('wr-goal', g)
                }}
                aria-label="Meta diária de palavras"
                className="w-16 rounded bg-white/10 px-1 py-0.5 text-center outline-none"
              />
              <span className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15">
                <span className="block h-full bg-[#d4a24c] transition-all" style={{ width: `${pct}%` }} />
              </span>
              {pct >= 100 && <span className="text-[#d4a24c]">meta batida!</span>}
            </span>
            <span className={`flex items-center gap-1.5 ${saveState === 'error' ? 'text-red-400' : ''}`}>
              <span className={`h-2 w-2 rounded-full ${saveState === 'saved' ? 'bg-emerald-400' : saveState === 'error' ? 'bg-red-400' : 'bg-[#d4a24c]'}`} />
              {SAVE_LABEL[saveState]}
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-[#24457a] bg-[#0f2547] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className={`text-xs ${saveState === 'error' ? 'text-red-400' : 'text-paper/50'}`}>{SAVE_LABEL[saveState]}</span>
        {pageField && (
          <button onClick={() => setFocus(true)} className="header-cta">
            ✎ Escrever em modo foco
          </button>
        )}
        {onDelete && (
          <button onClick={() => onDelete(row)} className="text-sm font-medium text-red-400 hover:underline">
            {deleteLabel}
          </button>
        )}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `${table}-${row.id}-${f.key}`
          const value = values[f.key] ?? ''
          return (
            <div key={f.key} className={f.half ? '' : 'sm:col-span-2'}>
              <label htmlFor={id} className="text-sm font-medium">
                {f.label}
                {f.page && <span className="ml-2 text-xs font-normal text-paper/45">{words.toLocaleString('pt-BR')} palavras · meta de hoje {pct}%</span>}
              </label>
              {f.type === 'textarea' && f.page ? (
                <PageTextarea id={id} value={String(value)} onChange={(v) => edit(f.key, v)} />
              ) : f.type === 'textarea' ? (
                <textarea id={id} value={String(value)} rows={f.rows ?? 4} onChange={(e) => edit(f.key, e.target.value)} className={inputClass} />
              ) : f.type === 'select' ? (
                <select id={id} value={String(value)} onChange={(e) => edit(f.key, e.target.value)} className={inputClass}>
                  {f.choices
                    ? f.choices.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))
                    : f.options?.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                </select>
              ) : f.type === 'number' ? (
                <input id={id} type="number" min={1} value={String(value)} onChange={(e) => edit(f.key, Number(e.target.value) || 0)} className={inputClass} />
              ) : (
                <input id={id} value={String(value)} placeholder={f.hint} onChange={(e) => edit(f.key, e.target.value)} className={inputClass} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export interface RowsSectionProps {
  table: TableName
  novelId?: string
  /** Colunas fixas enviadas ao criar um item (alternativa a novelId). */
  base?: Record<string, string | number>
  /** Conteúdo extra abaixo do editor do item selecionado. */
  aside?: (row: Row) => React.ReactNode
  rows: Row[]
  setRows: (updater: (current: Row[]) => Row[]) => void
  fields: FieldDef[]
  itemLabel: string
  newLabel: string
  emptyText: string
  title: (row: Row) => string
  subtitle?: (row: Row) => string
  newDefaults: (rows: Row[]) => Record<string, string | number>
  sort: (a: Row, b: Row) => number
}

export function RowsSection({ table, novelId, base, aside, rows, setRows, fields, itemLabel, newLabel, emptyText, title, subtitle, newDefaults, sort }: RowsSectionProps) {
  const [selectedId, setSelectedId] = useState<string | null>(rows[0]?.id ?? null)
  const [error, setError] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<Row | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  async function handleNew() {
    setError(null)
    const { data, error: insertError } = await supabase
      .from(table)
      .insert({ ...(novelId ? { novel_id: novelId } : {}), ...base, ...newDefaults(rows) })
      .select('*')
      .single()
    if (insertError || !data) {
      setError(`Não foi possível criar ${itemLabel}.`)
      return
    }
    setRows((current) => [...current, data as Row].sort(sort))
    setSelectedId((data as Row).id)
  }

  function handleSaved(saved: Row) {
    setRows((current) => current.map((r) => (r.id === saved.id ? saved : r)).sort(sort))
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    setDeleteError(null)
    const { error: failure } = await supabase.from(table).delete().eq('id', toDelete.id)
    setDeleting(false)
    if (failure) {
      setDeleteError('Não foi possível excluir. Tente novamente.')
      return
    }
    const remaining = rows.filter((r) => r.id !== toDelete.id)
    setRows(() => remaining)
    if (selectedId === toDelete.id) setSelectedId(remaining[0]?.id ?? null)
    setToDelete(null)
  }

  const selected = rows.find((r) => r.id === selectedId) ?? null

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-paper/60">
          {rows.length} {rows.length === 1 ? 'item' : 'itens'}
        </p>
        <button onClick={() => void handleNew()} className="header-cta">
          {newLabel}
        </button>
      </div>
      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      {rows.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#24457a] bg-[#0f2547] p-8 text-center text-sm text-paper/55">{emptyText}</div>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[18rem_1fr]">
          <ul className="max-h-[70vh] self-start overflow-y-auto rounded-2xl border border-[#24457a] bg-[#0f2547]">
            {rows.map((r) => (
              <li key={r.id} className="border-b border-[#24457a] last:border-b-0">
                <button onClick={() => setSelectedId(r.id)} className={`w-full px-4 py-3 text-left transition ${r.id === selectedId ? 'bg-gold/15' : 'hover:bg-white/5'}`}>
                  <p className="truncate text-sm font-medium">{title(r)}</p>
                  {subtitle && <p className="mt-0.5 truncate text-xs text-paper/45">{subtitle(r)}</p>}
                </button>
              </li>
            ))}
          </ul>
          {selected && (
            <div className="min-w-0 space-y-6">
              <RowEditor key={selected.id} table={table} row={selected} fields={fields} onSaved={handleSaved} onDelete={setToDelete} />
              {aside?.(selected)}
            </div>
          )}
        </div>
      )}
      {toDelete && (
        <ConfirmDialog
          title={`Excluir ${itemLabel}?`}
          message={`"${title(toDelete)}" será removido definitivamente.`}
          confirmLabel="Excluir"
          busy={deleting}
          error={deleteError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setToDelete(null)}
        />
      )}
    </div>
  )
}

type Tab = 'geral' | 'capitulos' | 'personagens' | 'notas'
const TABS: { id: Tab; label: string }[] = [
  { id: 'geral', label: 'Visão geral' },
  { id: 'capitulos', label: 'Capítulos' },
  { id: 'personagens', label: 'Personagens' },
  { id: 'notas', label: 'Notas' },
]

export function wordCount(text: string) {
  const t = text.trim()
  return t ? t.split(/\s+/).length : 0
}

// Meta diária de palavras (guardada só neste navegador).
const todayKey = () => `wr-day-${new Date().toISOString().slice(0, 10)}`
function readNum(key: string, fallback: number) {
  try {
    const n = Number(localStorage.getItem(key))
    return Number.isFinite(n) && n > 0 ? n : fallback
  } catch {
    return fallback
  }
}
function writeNum(key: string, n: number) {
  try {
    localStorage.setItem(key, String(n))
  } catch {
    /* sem armazenamento: ignora */
  }
}

export default function Romance({ embedded = false }: { embedded?: boolean }) {
  const { user, profile, signOut } = useAuth()
  const allowed = user?.email?.toLowerCase() === ROMANCE_OWNER_EMAIL

  const [tab, setTab] = useState<Tab>('geral')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [novels, setNovels] = useState<Row[]>([])
  const [novelId, setNovelId] = useState<string | null>(null)
  const [childrenLoading, setChildrenLoading] = useState(false)
  const [chapters, setChapters] = useState<Row[]>([])
  const [characters, setCharacters] = useState<Row[]>([])
  const [notes, setNotes] = useState<Row[]>([])
  const novel = novels.find((n) => n.id === novelId) ?? null

  useEffect(() => {
    if (!allowed) return
    void (async () => {
      const { data, error: novelError } = await supabase.from('novels').select('*').order('created_at', { ascending: true })
      if (novelError) {
        setError('Não foi possível carregar o romance. Confirme se o patch SQL do romance foi aplicado.')
      } else {
        const list = (data as Row[]) ?? []
        setNovels(list)
        setNovelId(list[0]?.id ?? null)
      }
      setLoading(false)
    })()
  }, [allowed])

  // Carrega capítulos, personagens e notas do romance selecionado.
  useEffect(() => {
    if (!novelId) return
    let cancelled = false
    setChildrenLoading(true)
    void (async () => {
      const [c, p, n] = await Promise.all([
        supabase.from('novel_chapters').select('*').eq('novel_id', novelId).order('number', { ascending: true }),
        supabase.from('novel_characters').select('*').eq('novel_id', novelId).order('position', { ascending: true }),
        supabase.from('novel_notes').select('*').eq('novel_id', novelId).order('position', { ascending: true }),
      ])
      if (cancelled) return
      setChapters((c.data as Row[]) ?? [])
      setCharacters((p.data as Row[]) ?? [])
      setNotes((n.data as Row[]) ?? [])
      setChildrenLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [novelId])

  if (!allowed) return <Navigate to="/dashboard" replace />

  async function createNovel() {
    setError(null)
    const { data, error: insertError } = await supabase.from('novels').insert({ title: 'Novo romance' }).select('*').single()
    if (insertError || !data) {
      setError('Não foi possível criar o romance.')
      return
    }
    setNovels((current) => [...current, data as Row])
    setNovelId((data as Row).id)
    setTab('geral')
  }

  function selectNovel(id: string) {
    if (id === novelId) return
    setNovelId(id)
    setTab('geral')
  }

  function handleNovelSaved(saved: Row) {
    // cover_url não é um campo do editor; preserva o valor atual para não voltar ao antigo.
    setNovels((current) => current.map((n) => (n.id === saved.id ? { ...saved, cover_url: n.cover_url } : n)))
  }

  async function handleCoverFile(file: File) {
    if (!novel) return
    setError(null)
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      setError('Escolha uma imagem de até 10 MB.')
      return
    }
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '')
    const path = `${novel.id}/capa-${Date.now()}.${ext || 'jpg'}`
    const { error: upError } = await supabase.storage.from('romance-capas').upload(path, file, { contentType: file.type })
    if (upError) {
      setError('Não foi possível enviar a capa. Confirme se o patch SQL da capa foi aplicado.')
      return
    }
    const url = supabase.storage.from('romance-capas').getPublicUrl(path).data.publicUrl
    const { error: dbError } = await supabase.from('novels').update({ cover_url: url }).eq('id', novel.id)
    if (dbError) {
      setError('A imagem foi enviada, mas não foi possível gravar a capa.')
      return
    }
    setNovels((current) => current.map((n) => (n.id === novel.id ? { ...n, cover_url: url } : n)))
  }

  async function removeCover() {
    if (!novel) return
    const { error: dbError } = await supabase.from('novels').update({ cover_url: '' }).eq('id', novel.id)
    if (dbError) {
      setError('Não foi possível remover a capa.')
      return
    }
    setNovels((current) => current.map((n) => (n.id === novel.id ? { ...n, cover_url: '' } : n)))
  }

  const totalWords = chapters.reduce((sum, c) => sum + wordCount(String(c.content ?? '')), 0)
  const byPosition = (a: Row, b: Row) => Number(a.position) - Number(b.position)

  return (
    <main className={embedded ? 'text-paper' : 'min-h-screen bg-[#111817] text-paper'}>
      {!embedded && <header className="border-b border-white/10 bg-navy text-white">
        <div className="container-page flex min-h-20 items-center justify-between gap-4">
          <div>
            <Link to="/dashboard" className="text-sm text-white/60 hover:text-white">
              ← Voltar ao painel
            </Link>
            <p className="mt-1 font-semibold">Romance</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-white/70 sm:inline">{profile?.display_name || user?.email}</span>
            <button onClick={() => void signOut()} className="rounded-full border border-white/30 px-4 py-2 text-sm transition hover:border-white">
              Sair
            </button>
          </div>
        </div>
      </header>}

      <div className={embedded ? '' : 'container-page py-10'}>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Escrita</p>
        <h1 className="mt-2 text-3xl font-semibold">{novel ? String(novel.title || 'Sem título') : 'Romance'}</h1>
        {novel && (
          <p className="mt-2 text-paper/60">
            {chapters.length} capítulos · {characters.length} personagens · {totalWords.toLocaleString('pt-BR')} palavras escritas
          </p>
        )}
        {novel && !childrenLoading && (
          <div className="mt-4">
            <BookPdfButton
              fileName={`${String(novel.title || 'romance').replace(/[^\w\-À-ú ]+/g, '').trim() || 'romance'}.pdf`}
              getBook={() => ({
                title: String(novel.title || 'Sem título'),
                subtitle: String(novel.subtitle || ''),
                author: String(novel.author || ''),
                coverUrl: String(novel.cover_url || ''),
                sections: [...chapters]
                  .sort((a, b) => Number(a.number) - Number(b.number))
                  .map((c) => {
                    const prologue = Number(c.number) === 0 || /^pr[óo]logo/i.test(String(c.title || '').trim())
                    return {
                      label: prologue ? '' : `Capítulo ${c.number}`,
                      title: String(c.title || (prologue ? 'Prólogo' : '')),
                      text: String(c.content || ''),
                    }
                  }),
              })}
            />
          </div>
        )}

        {error && <p className="mt-6 text-sm text-red-400">{error}</p>}

        {loading ? (
          <p className="mt-8 text-sm text-paper/50">Carregando…</p>
        ) : !novel ? (
          !error && (
            <div className="mt-8 rounded-2xl border border-[#24457a] bg-[#0f2547] p-8 text-center">
              <p className="text-sm text-paper/55">Nenhum romance cadastrado ainda.</p>
              <button onClick={() => void createNovel()} className="mt-4 text-sm font-semibold text-gold-light hover:underline">
                Criar romance
              </button>
            </div>
          )
        ) : (
          <>
            <div className="mt-8 flex flex-wrap items-center gap-2" aria-label="Romances">
              {novels.map((n) => (
                <button
                  key={n.id}
                  onClick={() => selectNovel(n.id)}
                  className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${n.id === novelId ? 'bg-white/15 text-white ring-1 ring-gold' : 'border border-white/15 text-paper/60 hover:border-white/40'}`}
                >
                  {String(n.title || 'Sem título')}
                </button>
              ))}
              <button onClick={() => void createNovel()} className="rounded-xl border border-dashed border-gold/60 px-4 py-2 text-sm font-semibold text-gold-light transition hover:bg-gold/10">
                + Novo romance
              </button>
            </div>

            <nav className="mt-8 flex flex-wrap gap-2" aria-label="Seções do romance">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`rounded-full px-5 py-2 text-sm font-medium transition ${tab === t.id ? 'bg-gold text-body' : 'border border-white/20 text-paper/70 hover:border-white/50'}`}
                >
                  {t.label}
                </button>
              ))}
            </nav>

            <div className="mt-6">
              {tab === 'geral' && (
                <>
                  <div className="mb-6 flex flex-wrap items-start gap-5 rounded-2xl border border-[#24457a] bg-[#0f2547] p-5">
                    {novel.cover_url ? (
                      <img src={String(novel.cover_url)} alt={`Capa de ${novel.title}`} className="w-40 rounded-lg shadow-lg" />
                    ) : (
                      <div className="flex aspect-[2/3] w-40 items-center justify-center rounded-lg border border-dashed border-white/25 p-3 text-center text-xs text-paper/50">
                        Sem capa
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-semibold">Capa do romance</p>
                      <p className="mt-1 text-xs text-paper/55">Imagem vertical (2:3 recomendado), até 10 MB.</p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <label className="cursor-pointer rounded-full bg-gold px-4 py-2 text-sm font-semibold text-body">
                          {novel.cover_url ? 'Trocar capa' : 'Enviar capa'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0]
                              e.target.value = ''
                              if (f) void handleCoverFile(f)
                            }}
                          />
                        </label>
                        {novel.cover_url && (
                          <button onClick={() => void removeCover()} className="rounded-full border border-white/25 px-4 py-2 text-sm text-paper/70 hover:border-white/50">
                            Remover
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <RowEditor key={novel.id} table="novels" row={novel} fields={NOVEL_FIELDS} onSaved={handleNovelSaved} />
                </>
              )}
              {tab !== 'geral' && childrenLoading && <p className="text-sm text-paper/50">Carregando…</p>}
              {tab === 'capitulos' && !childrenLoading && (
                <RowsSection
                  key={novel.id}
                  table="novel_chapters"
                  novelId={String(novel.id)}
                  rows={chapters}
                  setRows={setChapters}
                  fields={CHAPTER_FIELDS}
                  itemLabel="o capítulo"
                  newLabel="+ Novo capítulo"
                  emptyText="Nenhum capítulo ainda."
                  title={(r) => `${r.number}. ${r.title || 'Sem título'}`}
                  subtitle={(r) => `${r.status} · ${wordCount(String(r.content ?? '')).toLocaleString('pt-BR')} palavras`}
                  newDefaults={(rows) => ({ number: rows.reduce((m, r) => Math.max(m, Number(r.number)), 0) + 1 })}
                  sort={(a, b) => Number(a.number) - Number(b.number)}
                />
              )}
              {tab === 'personagens' && !childrenLoading && (
                <RowsSection
                  key={novel.id}
                  table="novel_characters"
                  novelId={String(novel.id)}
                  rows={characters}
                  setRows={setCharacters}
                  fields={CHARACTER_FIELDS}
                  itemLabel="o personagem"
                  newLabel="+ Novo personagem"
                  emptyText="Nenhum personagem ainda."
                  title={(r) => String(r.name || 'Sem nome')}
                  subtitle={(r) => [r.kind, r.role].filter(Boolean).join(' · ')}
                  newDefaults={(rows) => ({ position: rows.reduce((m, r) => Math.max(m, Number(r.position)), 0) + 1 })}
                  sort={byPosition}
                />
              )}
              {tab === 'notas' && !childrenLoading && (
                <RowsSection
                  key={novel.id}
                  table="novel_notes"
                  novelId={String(novel.id)}
                  rows={notes}
                  setRows={setNotes}
                  fields={NOTE_FIELDS}
                  itemLabel="a nota"
                  newLabel="+ Nova nota"
                  emptyText="Nenhuma nota ainda."
                  title={(r) => String(r.title || 'Sem título')}
                  subtitle={(r) => String(r.kind)}
                  newDefaults={(rows) => ({ position: rows.reduce((m, r) => Math.max(m, Number(r.position)), 0) + 1 })}
                  sort={byPosition}
                />
              )}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
