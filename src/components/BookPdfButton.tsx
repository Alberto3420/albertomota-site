import { useState } from 'react'
import { buildBookPdf, type BookData } from '../lib/bookPdf'

interface Props {
  /** Monta os dados do livro no momento do clique (sempre com o texto mais recente). */
  getBook: () => BookData
  fileName: string
  label?: string
}

export default function BookPdfButton({ getBook, fileName, label = 'Gerar PDF' }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null)

  async function generate() {
    setBusy(true)
    setError(null)
    setFallbackUrl(null)
    // Abre a aba já no clique (evita bloqueio de pop-up); o PDF entra nela quando ficar pronto.
    const tab = window.open('', '_blank')
    if (tab) tab.document.title = 'Gerando PDF…'
    try {
      const blob = await buildBookPdf(getBook())
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      if (tab && !tab.closed) {
        tab.location.href = url
      } else {
        setFallbackUrl(url) // pop-up bloqueado: oferece o link
      }
    } catch {
      tab?.close()
      setError('Não foi possível gerar o PDF.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button onClick={() => void generate()} disabled={busy} className="header-cta disabled:opacity-60">
        {busy ? 'Gerando…' : label}
      </button>
      {error && <span className="ml-3 text-sm text-red-400">{error}</span>}
      {fallbackUrl && (
        <a href={fallbackUrl} target="_blank" rel="noreferrer" download={fileName} className="ml-3 text-sm font-semibold text-gold-light underline">
          Pop-up bloqueado — clique aqui para abrir o PDF
        </a>
      )}
    </>
  )
}
