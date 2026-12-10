import { useEffect, useLayoutEffect, useRef, useState } from 'react'
// The legacy build carries its own polyfills (Promise.try, Map.getOrInsertComputed, ...): the standard one fails on browsers a year or so old.
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { currentPage, stepZoom, ZOOM_MAX, ZOOM_MIN } from './model'
import './pdf.css'

GlobalWorkerOptions.workerSrc = workerUrl

/** Canvas bitmaps above this many pixels are rendered at a lower resolution (phones run out of memory first). */
const MAX_PIXELS = 16_000_000
/** The page width at 100% zoom never exceeds this, so desktop screens do not show a poster-sized page. */
const MAX_FIT_WIDTH = 920

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; doc: PDFDocumentProxy; ratio: number }

interface Props {
  src: string
  name: string
  /** Null when the owner switched downloading off. */
  download: string | null
}

/** Scrollable pages of a PDF with zoom and a page counter. Pages are rendered only near the viewport. */
export default function PdfViewer({ src, name, download }: Props) {
  const { t, locale } = useI18n()
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [zoom, setZoom] = useState(1)
  const [fit, setFit] = useState(0)
  const [page, setPage] = useState(1)
  const scroller = useRef<HTMLDivElement>(null)
  const anchor = useRef<number | null>(null)

  useEffect(() => {
    const task = getDocument({
      url: src,
      withCredentials: true,
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/',
    })
    task.promise
      .then(async (doc) => {
        const first = (await doc.getPage(1)).getViewport({ scale: 1 })
        setLoad({ status: 'ready', doc, ratio: first.height / first.width })
      })
      .catch(() => setLoad({ status: 'error' }))
    return () => void task.destroy()
  }, [src])

  const ready = load.status === 'ready'
  // The width a page has at 100%: the scroller's whole width (the board hugs the page), capped for big screens.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!element || !ready) return
    const measure = () => setFit(Math.min(MAX_FIT_WIDTH, element.clientWidth))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ready])

  useEffect(() => {
    if (ready) scroller.current?.focus({ preventScroll: true })
  }, [ready])

  // Keep the same part of the document in view when the zoom changes.
  useLayoutEffect(() => {
    const element = scroller.current
    if (element && anchor.current !== null) element.scrollTop = anchor.current * element.scrollHeight
    anchor.current = null
  }, [zoom, fit])

  const zoomBy = (direction: 1 | -1) => {
    const element = scroller.current
    if (element) anchor.current = element.scrollTop / element.scrollHeight
    setZoom((z) => stepZoom(z, direction))
  }

  const pending = useRef(false)
  const onScroll = () => {
    if (pending.current) return
    pending.current = true
    requestAnimationFrame(() => {
      pending.current = false
      const element = scroller.current
      if (!element) return
      const tops = Array.from(element.querySelectorAll<HTMLElement>('.pdf-page'), (el) => el.offsetTop)
      setPage(currentPage(tops, element.scrollTop + element.clientHeight / 3))
    })
  }

  if (load.status === 'error') {
    return (
      <div className="state pv-state">
        <span className="big gray" aria-hidden="true">
          <Icon name="pdf" size={44} />
        </span>
        <h2>{t('preview.pdf.error.title')}</h2>
        <p>{t('preview.pdf.error.text')}</p>
        {download && (
          <a className="btn primary" href={download} download={name}>
            <Icon name="download" size={16} />
            {t('preview.download')}
          </a>
        )}
      </div>
    )
  }
  if (load.status === 'loading') return <div className="pv-img loading" role="status" aria-label={t('loading')} />

  const { doc, ratio } = load
  const width = Math.round(fit * zoom)
  const percent = new Intl.NumberFormat(locale, { style: 'percent' }).format(zoom)

  return (
    <div className="pdf">
      <div
        ref={scroller}
        className="pdf-scroll"
        tabIndex={0}
        role="document"
        aria-label={name}
        onScroll={onScroll}
        onKeyDown={(event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) return
          if (event.key === '+' || event.key === '=') zoomBy(1)
          else if (event.key === '-') zoomBy(-1)
          else if (event.key === '0') setZoom(1)
        }}
      >
        {fit > 0 &&
          Array.from({ length: doc.numPages }, (_, i) => <PdfPage key={i} doc={doc} number={i + 1} width={width} ratio={ratio} root={scroller} />)}
      </div>
      <div className="pdf-bar" role="toolbar" aria-label={t('preview.pdf.toolbar')}>
        <button type="button" className="ibtn" aria-label={t('preview.pdf.zoom_out')} disabled={zoom <= ZOOM_MIN} onClick={() => zoomBy(-1)}>
          <Icon name="minus" size={18} />
        </button>
        <span className="num pdf-pos" aria-live="polite">
          {t('preview.pdf.page', { n: page, m: doc.numPages })}
          <small>{percent}</small>
        </span>
        <button type="button" className="ibtn" aria-label={t('preview.pdf.zoom_in')} disabled={zoom >= ZOOM_MAX} onClick={() => zoomBy(1)}>
          <Icon name="plus" size={18} />
        </button>
      </div>
    </div>
  )
}

interface PageProps {
  doc: PDFDocumentProxy
  number: number
  width: number
  /** Height over width of page 1: the placeholder size until this page has been measured. */
  ratio: number
  root: React.RefObject<HTMLDivElement | null>
}

/** One page: an empty box of the right size until it nears the viewport, then a canvas; far away it is released again. */
function PdfPage({ doc, number, width, ratio, root }: PageProps) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  const [own, setOwn] = useState<number | null>(null)
  // pdf.js refuses a second render on a canvas until the cancelled one has settled.
  const settled = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { root: root.current, rootMargin: '100% 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [root])

  useEffect(() => {
    const target = canvas.current
    if (!near || !target || width <= 0) return
    let cancelled = false
    let cancel: (() => void) | null = null
    const run = settled.current
      .then(() => (cancelled ? undefined : doc.getPage(number)))
      .then((page) => {
        if (!page || cancelled) return
        const base = page.getViewport({ scale: 1 })
        setOwn(base.height / base.width)
        const scale = width / base.width
        const density = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (base.width * base.height * scale * scale)))
        const viewport = page.getViewport({ scale: scale * density })
        target.width = Math.floor(viewport.width)
        target.height = Math.floor(viewport.height)
        const task = page.render({ canvas: target, viewport })
        cancel = () => task.cancel()
        return task.promise
      })
      .catch(() => undefined) // a cancelled render (zoomed again, scrolled away) is expected
    settled.current = run
    return () => {
      cancelled = true
      cancel?.()
      target.width = 0
      target.height = 0
    }
  }, [near, doc, number, width])

  return (
    <div ref={box} className="pdf-page" style={{ width, height: Math.round(width * (own ?? ratio)) }} data-page={number}>
      {near && <canvas ref={canvas} />}
    </div>
  )
}
