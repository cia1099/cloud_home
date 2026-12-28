import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import type { Subtitle } from '../api/files'
import type { MediaApi } from '../api/media'
import { useFloating } from '../components/floating'
import { Icon } from '../components/Icon'
import { useMediaInfo } from '../files/mediaInfo'
import { useI18n } from '../i18n/useI18n'
import { ConvertPanel } from './ConvertPanel'
import { PlayerIcon } from './PlayerIcon'
import { Shortcuts } from './Shortcuts'
import {
  MIN_TAP_SEEK_DURATION,
  SPEEDS,
  TAP_WINDOW_MS,
  baseName,
  clampTime,
  commandForKey,
  cueText,
  formatClock,
  formatLabel,
  initialTrack,
  isFinished,
  keyboardTrack,
  probeMime,
  registerTap,
  shouldResume,
  stepSpeed,
  tapSeekTotal,
  tapZone,
  trackLabel,
  type Command,
  type TapRun,
  type TapZone,
} from './model'
import { keepInPip, pauseOthers, releaseKept, releaseMedia } from './release'
import { clearPosition, loadAutoplay, loadPosition, loadSubtitleChoice, loadVolume, saveAutoplay, savePosition, saveSubtitleChoice, saveVolume } from './storage'
import './player.css'

const HIDE_AFTER_MS = 3000
const SAVE_EVERY_MS = 5000
const SPINNER_AFTER_MS = 500
const CLICK_DELAY_MS = 260
const NEXT_COUNTDOWN_S = 5

export interface PlayerNeighbor {
  id: string
  name: string
}

interface Props {
  kind: 'audio' | 'video'
  name: string
  mime: string | null
  sizeBytes: number
  /** Inline stream with Range support. */
  src: string
  /** Attachment download. */
  downloadHref: string
  /** Key for the stored position: the signed-in user, or "public". */
  userId: string
  fileId: string
  /** Info (tags, duration), poster or cover art, and the `.srt` / `.vtt` files next to the video. */
  media: MediaApi
  previous: PlayerNeighbor | null
  next: PlayerNeighbor | null
  /** Opens a neighbour; `play` is true when the player just finished the file before it. */
  onGo: (id: string, play: boolean) => void
  /** Start playing as soon as the file is ready (the previous one ended and Autoplay Next moved on). */
  autoStart: boolean
  /** Embedded in a page (public share): a 16:9 box, no stage. */
  embed: boolean
  /** The video's width over height, once its metadata is known: the preview board takes this shape. */
  onAspect?: (ratio: number) => void
  /**
   * The video went into Picture-in-Picture: the host closes its layer so the page behind is usable. The element is not released,
   * it keeps playing in the window until the window closes or another player starts (R-088).
   */
  onPip?: () => void
}

type Menu = 'speed' | 'subs' | 'more' | null

interface FullscreenVideo extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void
}

const phoneQuery = '(max-width: 640px)'
const subscribePhone = (callback: () => void) => {
  const list = window.matchMedia(phoneQuery)
  list.addEventListener('change', callback)
  return () => list.removeEventListener('change', callback)
}
const isPhone = () => window.matchMedia(phoneQuery).matches

function IconButton({ label, icon, onClick, pressed, expanded, large, size, disabled }: { disabled?: boolean; label: string; icon: Parameters<typeof PlayerIcon>[0]['name']; onClick: (event: MouseEvent<HTMLButtonElement>) => void; pressed?: boolean; expanded?: boolean; large?: boolean; size?: number }) {
  return (
    <button type="button" className={large ? 'ibtn lg' : 'ibtn'} aria-label={label} aria-pressed={pressed} disabled={disabled} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : 'menu'} onClick={onClick}>
      <PlayerIcon name={icon} size={size ?? 26} />
    </button>
  )
}

/** A menu next to its button that takes focus when it opens or changes and moves it with the arrow keys. */
function MenuPanel({ anchor, onClose, label, menu, children }: { anchor: Element; onClose: () => void; label: string; menu: string; children: ReactNode }) {
  const panel = useFloating(anchor, onClose)
  useEffect(() => panel.current?.querySelector<HTMLElement>('[aria-checked=true], button')?.focus({ preventScroll: true }), [menu, panel])
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('button') ?? [])
    const at = items.indexOf(document.activeElement as HTMLElement)
    items[(at + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
  }
  return (
    <div ref={panel} popover="manual" className="floating pl-menu" role="menu" aria-label={label} onKeyDown={onKeyDown}>
      {children}
    </div>
  )
}

/** Video and audio player (design/player-spec.md): custom controls over a real media element streaming with Range requests. */
export function Player(props: Props) {
  const { kind, name, mime, sizeBytes, src: original, downloadHref, userId, fileId, media: source, previous, next, onGo, autoStart, embed, onAspect, onPip } = props
  const { t, locale, bytes } = useI18n()
  const phone = useSyncExternalStore(subscribePhone, isPhone)
  const root = useRef<HTMLDivElement>(null)
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null)
  // Set when the host closed its layer because of Picture-in-Picture: the unmount then parks the playing element instead of releasing it.
  const handedOff = useRef(false)
  // A detached element keeps playing (and keeps its Picture-in-Picture window), so leaving the page or retrying releases it.
  const mediaRef = useCallback((node: (HTMLVideoElement & HTMLAudioElement) | null) => {
    media.current = node
    if (!node) return undefined
    releaseKept()
    return () => (handedOff.current && document.pictureInPictureElement === node ? keepInPip(node) : releaseMedia(node))
  }, [])
  const bar = useRef<HTMLDivElement>(null)
  const scrub = useRef<HTMLDivElement>(null)
  const lastSave = useRef(0)
  const tapRun = useRef<TapRun | null>(null)
  const tapTimer = useRef(0)
  const clickTimer = useRef(0)
  const idleTimer = useRef(0)
  const resumeAt = useRef<number | null>(null)

  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [waiting, setWaiting] = useState(true)
  const [spinner, setSpinner] = useState(false)
  const [drag, setDrag] = useState<number | null>(null)
  const [hoverFraction, setHoverFraction] = useState(0)
  const [idle, setIdle] = useState(false)
  /** The open menu and the control bar button it hangs from. */
  const [opened, setOpened] = useState<{ which: Exclude<Menu, null>; button: HTMLElement } | null>(null)
  const menu: Menu = opened?.which ?? null
  const [help, setHelp] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [volume, setVolume] = useState(() => loadVolume())
  const [fullscreen, setFullscreen] = useState(false)
  const [pip, setPip] = useState(false)
  const [tracks, setTracks] = useState<Subtitle[]>([])
  const [active, setActive] = useState<Subtitle | null>(null)
  const [cue, setCue] = useState('')
  const [resumed, setResumed] = useState<number | null>(null)
  const [flash, setFlash] = useState<{ zone: TapZone; total: number; key: number } | null>(null)
  const [pill, setPill] = useState('')
  const [announce, setAnnounce] = useState('')
  const [autoplay, setAutoplay] = useState(() => loadAutoplay(kind))
  const [countdown, setCountdown] = useState<number | null>(null)
  const [failure, setFailure] = useState<'unsupported' | 'network' | null>(null)
  const [attempt, setAttempt] = useState(0)
  /** `yes`: playing the server's H.264 conversion; `failed`: even that did not play, so only Download is left. */
  const [converted, setConverted] = useState<'no' | 'yes' | 'failed'>('no')

  const info = useMediaInfo(source)
  const poster = info?.has_poster ? source.posterUrl : undefined
  const mimeProbe = probeMime(mime)
  const src = converted === 'yes' ? source.transcode.streamUrl : original
  const unsupported = failure === 'unsupported' || (converted === 'no' && mimeProbe !== null && typeof document !== 'undefined' && document.createElement(kind).canPlayType(mimeProbe) === '')
  const isVideo = kind === 'video'
  const controlsPinned = !isVideo || !playing || menu !== null || help || waiting
  const hidden = isVideo && !controlsPinned && idle
  const canFullscreen = isVideo && (document.fullscreenEnabled || 'webkitEnterFullscreen' in document.createElement('video'))
  const canPip = isVideo && document.pictureInPictureEnabled

  /* ---- auto-hide ---- */
  const wake = useCallback(() => {
    setIdle(false)
    window.clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => {
      const focused = bar.current?.contains(document.activeElement) && document.activeElement?.matches(':focus-visible')
      if (!focused) setIdle(true)
    }, HIDE_AFTER_MS)
  }, [])
  useEffect(() => {
    wake()
    return () => window.clearTimeout(idleTimer.current)
  }, [wake, playing, menu, help])

  useEffect(() => {
    const timers = [tapTimer, clickTimer]
    return () => timers.forEach((timer) => window.clearTimeout(timer.current))
  }, [])

  /* ---- buffering spinner after 500 ms ---- */
  useEffect(() => {
    if (!waiting || failure !== null) return
    const timer = window.setTimeout(() => setSpinner(true), SPINNER_AFTER_MS)
    return () => {
      window.clearTimeout(timer)
      setSpinner(false)
    }
  }, [waiting, failure])

  /* ---- volume ---- */
  useEffect(() => {
    const element = media.current
    if (!element) return
    element.volume = volume.volume
    element.muted = volume.muted
    saveVolume(volume.volume, volume.muted)
  }, [volume])

  /* ---- subtitles ---- */
  useEffect(() => {
    if (!isVideo) return
    const controller = new AbortController()
    source
      .subtitles(controller.signal)
      .then((found) => {
        setTracks(found)
        setActive(initialTrack(found, loadSubtitleChoice()))
      })
      .catch(() => undefined) // No list: the player works without subtitles.
    return () => controller.abort()
  }, [source, isVideo])

  useEffect(() => {
    const element = media.current
    const track = element?.textTracks[0]
    if (!element || !track || !active) {
      setCue('')
      return
    }
    track.mode = 'hidden'
    const update = () => setCue(Array.from(track.activeCues ?? []).map((c) => cueText((c as VTTCue).text)).join('\n'))
    track.addEventListener('cuechange', update)
    update()
    return () => {
      track.removeEventListener('cuechange', update)
      setCue('')
    }
  }, [active, attempt])

  const chooseTrack = useCallback(
    (track: Subtitle | null) => {
      setActive(track)
      if (track === null) saveSubtitleChoice('off')
      else if (track.lang) saveSubtitleChoice(track.lang)
      setAnnounce(t('pl.live_subs', { l: track ? trackLabel(track) : t('pl.subs_off') }))
    },
    [t],
  )

  /* ---- resume position ---- */
  const persist = useCallback(() => {
    const element = media.current
    if (!element || !(element.duration > 0)) return
    if (isFinished(element.currentTime, element.duration)) clearPosition(userId, fileId)
    else savePosition(userId, fileId, { t: element.currentTime, d: element.duration, u: Date.now() })
    lastSave.current = Date.now()
  }, [userId, fileId])
  useEffect(() => {
    const onHidden = () => document.visibilityState === 'hidden' && persist()
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('pagehide', persist)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('pagehide', persist)
      persist()
    }
  }, [persist])
  useEffect(() => {
    if (resumed === null) return
    const timer = window.setTimeout(() => setResumed(null), 6000)
    return () => window.clearTimeout(timer)
  }, [resumed])

  /* ---- fullscreen, picture in picture ---- */
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    const element = media.current
    if (!element) return
    const enter = () => {
      setPip(true)
      if (!onPip) return
      handedOff.current = true
      onPip()
    }
    const leave = () => {
      setPip(false)
      handedOff.current = false
    }
    element.addEventListener('enterpictureinpicture', enter)
    element.addEventListener('leavepictureinpicture', leave)
    return () => {
      element.removeEventListener('enterpictureinpicture', enter)
      element.removeEventListener('leavepictureinpicture', leave)
    }
  }, [attempt, unsupported, onPip])
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (document.fullscreenEnabled) void root.current?.requestFullscreen()
    else (media.current as FullscreenVideo | null)?.webkitEnterFullscreen?.()
  }, [])
  const togglePip = useCallback(() => {
    if (document.pictureInPictureElement) void document.exitPictureInPicture()
    else void media.current?.requestPictureInPicture().catch(() => undefined)
  }, [])

  /* ---- actions ---- */
  const toggle = useCallback(() => {
    const element = media.current
    if (!element) return
    if (element.paused) void element.play().catch(() => undefined)
    else element.pause()
  }, [])
  const seekTo = useCallback((seconds: number) => {
    const element = media.current
    if (!element) return
    element.currentTime = clampTime(seconds, element.duration)
    setTime(element.currentTime)
  }, [])
  const seekBy = useCallback((delta: number) => seekTo((media.current?.currentTime ?? 0) + delta), [seekTo])
  const say = useCallback((text: string) => {
    setPill(text)
    window.setTimeout(() => setPill((current) => (current === text ? '' : current)), 1200)
  }, [])
  const setRate = useCallback(
    (rate: number) => {
      const element = media.current
      if (!element) return
      element.preservesPitch = true
      element.playbackRate = rate
      setSpeed(rate)
      say(t('pl.speed_set', { s: rate }))
    },
    [say, t],
  )
  const go = useCallback((neighbor: PlayerNeighbor | null, play: boolean) => neighbor && onGo(neighbor.id, play), [onGo])
  const closeMenu = useCallback(() => {
    opened?.button.focus({ preventScroll: true })
    setOpened(null)
  }, [opened])
  const openMenu = (which: Exclude<Menu, null>, button: HTMLElement) => setOpened((current) => (current?.which === which ? null : { which, button }))

  const run = useCallback(
    (command: Command) => {
      const element = media.current
      if (command.type === 'file') go(command.direction === 1 ? next : previous, false)
      else if (command.type === 'help') setHelp((open) => !open)
      if (!element) return
      switch (command.type) {
        case 'toggle':
          toggle()
          setAnnounce(t(element.paused ? 'pl.live_playing' : 'pl.live_paused'))
          break
        case 'seek':
          seekBy(command.by)
          break
        case 'seekTo':
          seekTo(element.duration * command.fraction)
          break
        case 'start':
          seekTo(0)
          break
        case 'end':
          seekTo(element.duration - 1)
          break
        case 'volume': {
          const level = Math.max(0, Math.min(1, Math.round((element.volume + command.by / 100) * 20) / 20))
          setVolume({ volume: level, muted: command.by > 0 ? false : level === 0 || element.muted })
          break
        }
        case 'mute':
          setVolume((v) => ({ ...v, muted: !v.muted }))
          break
        case 'fullscreen':
          if (canFullscreen) toggleFullscreen()
          break
        case 'speed':
          setRate(stepSpeed(element.playbackRate, command.direction))
          break
        case 'subtitles':
          if (tracks.length > 0) chooseTrack(active ? null : keyboardTrack(tracks, loadSubtitleChoice(), locale))
          break
        case 'pip':
          if (canPip) togglePip()
          break
      }
    },
    [toggle, seekBy, seekTo, t, canFullscreen, toggleFullscreen, setRate, tracks, chooseTrack, active, locale, canPip, togglePip, go, next, previous],
  )

  const onKeyDown = (event: globalThis.KeyboardEvent) => {
    const own = root.current?.closest('dialog') ?? null
    const target = event.target as HTMLElement
    const dialog = target.closest('dialog')
    if (event.defaultPrevented || (dialog !== null && dialog !== own)) return // Another dialog (Share) has the keyboard.
    wake()
    if (event.key === 'Escape') {
      if (help) setHelp(false)
      else if (menu) closeMenu()
      else return
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (help) return
    if (target.matches('input, textarea')) return
    if ((event.key === ' ' || event.key === 'Enter') && target.matches('button, [role=menuitemradio], [role=menuitem]')) return
    if (menu && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) return
    const command = commandForKey(event)
    if (!command) return
    event.preventDefault()
    run(command)
  }

  // The preview dialog owns the focus, so shortcuts are listened for on the document (capture, to beat the dialog's own Escape).
  const keyHandler = useRef(onKeyDown)
  useEffect(() => {
    keyHandler.current = onKeyDown
  })
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => keyHandler.current(event)
    document.addEventListener('keydown', listener, true)
    return () => document.removeEventListener('keydown', listener, true)
  }, [])

  /* ---- tap and click gestures ---- */
  const seekFrom = (zone: TapZone, total: number) => {
    seekBy(zone === 'left' ? -10 : 10)
    setFlash({ zone, total, key: Date.now() })
    window.setTimeout(() => setFlash(null), 700)
  }
  const onSurfacePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    wake()
    if (menu) {
      closeMenu()
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const zone = tapZone(event.clientX - rect.left, rect.width)
    const element = media.current
    const seekable = element !== null && element.duration >= MIN_TAP_SEEK_DURATION
    if (event.pointerType === 'mouse') {
      if (event.detail >= 2) {
        window.clearTimeout(clickTimer.current)
        if (zone === 'center') toggleFullscreen()
        else if (seekable) seekFrom(zone, 10)
      } else {
        window.clearTimeout(clickTimer.current)
        clickTimer.current = window.setTimeout(toggle, CLICK_DELAY_MS)
      }
      return
    }
    const tap = registerTap(tapRun.current, zone, Date.now())
    tapRun.current = tap
    window.clearTimeout(tapTimer.current)
    if (tap.count === 1) {
      tapTimer.current = window.setTimeout(() => setIdle((current) => !current), TAP_WINDOW_MS)
    } else if (zone === 'center') {
      if (tap.count === 2) toggle()
    } else if (seekable) {
      seekFrom(zone, tapSeekTotal(tap))
    }
  }

  /* ---- scrubbing ---- */
  const fractionAt = (event: PointerEvent) => {
    const rect = scrub.current?.getBoundingClientRect()
    return rect && rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0
  }
  const onScrubKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      event.stopPropagation()
      seekBy(event.key === 'PageUp' ? 10 : -10)
    }
  }

  /* ---- Media Session ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const session = navigator.mediaSession
    session.metadata = new MediaMetadata({
      title: info?.title || baseName(name),
      artist: info?.artist ?? '',
      album: info?.album ?? '',
      artwork: poster ? [{ src: poster, sizes: '640x640', type: 'image/jpeg' }] : [],
    })
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ['play', toggle],
      ['pause', toggle],
      ['seekbackward', () => seekBy(-10)],
      ['seekforward', () => seekBy(10)],
      ['seekto', (details) => details.seekTime !== undefined && seekTo(details.seekTime)],
      ['previoustrack', previous ? () => go(previous, true) : null],
      ['nexttrack', next ? () => go(next, true) : null],
    ]
    for (const [action, handler] of handlers) session.setActionHandler(action, handler)
    return () => {
      for (const [action] of handlers) session.setActionHandler(action, null)
      session.metadata = null
      session.playbackState = 'none'
    }
  }, [name, info, poster, toggle, seekBy, seekTo, go, previous, next])
  useEffect(() => {
    if ('mediaSession' in navigator && duration > 0 && Number.isFinite(duration)) {
      navigator.mediaSession.setPositionState({ duration, position: Math.min(time, duration), playbackRate: speed })
    }
  }, [Math.floor(time), duration, speed]) // eslint-disable-line react-hooks/exhaustive-deps -- once per second

  /* ---- Autoplay Next countdown ---- */
  useEffect(() => {
    if (countdown === null) return
    if (countdown <= 0) {
      go(next, true)
      return
    }
    const timer = window.setTimeout(() => setCountdown(countdown - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [countdown, go, next])

  /* ---- media events ---- */
  const element = () => media.current
  const onLoadedMetadata = () => {
    const el = element()
    if (!el) return
    setDuration(el.duration)
    if (el.videoWidth > 0 && el.videoHeight > 0) onAspect?.(el.videoWidth / el.videoHeight)
    const entry = loadPosition(userId, fileId)
    const at = resumeAt.current ?? (entry && shouldResume(entry, kind) ? entry.t : null)
    resumeAt.current = null
    if (at !== null && at > 0) {
      el.currentTime = at
      setTime(at)
      setResumed(at)
    }
    if (autoStart && attempt === 0) void el.play().catch(() => undefined)
  }
  const onError = () => {
    const code = element()?.error?.code
    setWaiting(false)
    setFailure(code === 3 || code === 4 ? 'unsupported' : 'network')
    if (converted === 'yes' && (code === 3 || code === 4)) setConverted('failed')
  }
  const retry = () => {
    resumeAt.current = time
    setFailure(null)
    setWaiting(true)
    setAttempt((n) => n + 1)
  }
  const onTimeUpdate = () => {
    const el = element()
    if (!el) return
    setTime(el.currentTime)
    const last = el.buffered.length > 0 ? el.buffered.end(el.buffered.length - 1) : 0
    setBuffered(last)
    if (!el.paused && Date.now() - lastSave.current >= SAVE_EVERY_MS) persist()
  }
  const onEnded = () => {
    setEnded(true)
    setPlaying(false)
    clearPosition(userId, fileId)
    if (autoplay && next) setCountdown(NEXT_COUNTDOWN_S)
  }

  const shown = drag !== null ? drag * duration : time
  const fraction = duration > 0 ? Math.min(1, shown / duration) : 0
  const mediaProps = {
    ref: mediaRef,
    src,
    preload: 'metadata' as const,
    onLoadedMetadata,
    onDurationChange: () => setDuration(element()?.duration ?? 0),
    onTimeUpdate,
    onProgress: onTimeUpdate,
    onPlay: () => {
      const el = element()
      if (el) pauseOthers(el)
      setPlaying(true)
      setEnded(false)
      setCountdown(null)
    },
    onPause: () => {
      setPlaying(false)
      persist()
    },
    onWaiting: () => setWaiting(true),
    onPlaying: () => setWaiting(false),
    onCanPlay: () => setWaiting(false),
    onEnded,
    onError,
    onRateChange: () => setSpeed(element()?.playbackRate ?? 1),
    onVolumeChange: () => {
      const el = element()
      if (el && (el.volume !== volume.volume || el.muted !== volume.muted)) setVolume({ volume: el.volume, muted: el.muted })
    },
  }

  /* ---- unsupported / failed ---- */
  if (unsupported) {
    return (
      <div ref={root} className={`pl${embed ? ' embed' : ''}${isVideo ? '' : ' audio'}${phone ? ' phone' : ''}`} tabIndex={-1}>
        <div className="pl-cant">
          <span className="tile" aria-hidden="true">
            <PlayerIcon name="filmx" size={34} />
          </span>
          <h2>{t('pl.cant_title')}</h2>
          <p>{t('pl.cant_text', { fmt: formatLabel(name) || (mime ?? ''), name })}</p>
          {converted === 'no' && (
            <ConvertPanel
              transcode={source.transcode}
              onReady={() => {
                setConverted('yes')
                setFailure(null)
                setWaiting(true)
                setAttempt((n) => n + 1)
              }}
            />
          )}
          <a className="btn primary" href={downloadHref} download={name}>
            {t('pl.download_size', { size: bytes(sizeBytes) })}
          </a>
        </div>
      </div>
    )
  }

  const subtitleTrack = active ? <track key={active.id} kind="subtitles" src={source.subtitleUrl(active.id)} srcLang={active.lang ?? undefined} label={trackLabel(active)} /> : null

  const speedLabel = (rate: number) => (rate === 1 ? t('pl.normal') : `${rate}×`)
  const check = (on: boolean) => <span className="chk">{on ? '✓' : ''}</span>
  const menuItems: ReactNode =
    menu === 'speed' ? (
      <>
        <h3>{t('pl.speed')}</h3>
        {SPEEDS.map((rate) => (
          <button
            key={rate}
            type="button"
            role="menuitemradio"
            aria-checked={speed === rate}
            onClick={() => {
              setRate(rate)
              closeMenu()
            }}
          >
            {check(speed === rate)}
            {speedLabel(rate)}
          </button>
        ))}
      </>
    ) : menu === 'subs' ? (
      <>
        <h3>{t('pl.subs')}</h3>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={active === null}
          onClick={() => {
            chooseTrack(null)
            closeMenu()
          }}
        >
          {check(active === null)}
          {t('pl.subs_off')}
        </button>
        {tracks.map((track) => (
          <button
            key={track.id}
            type="button"
            role="menuitemradio"
            aria-checked={active?.id === track.id}
            lang={track.lang ?? undefined}
            onClick={() => {
              chooseTrack(track)
              closeMenu()
            }}
          >
            {check(active?.id === track.id)}
            {trackLabel(track)}
          </button>
        ))}
        <p className="hint">{t('pl.subs_hint')}</p>
      </>
    ) : menu === 'more' ? (
      <>
        <button type="button" role="menuitem" onClick={() => setOpened((current) => current && { ...current, which: 'speed' })}>
          <PlayerIcon name="speed" size={20} />
          {t('pl.speed')}
          <span className="sub">{speedLabel(speed)}</span>
        </button>
        {next && (
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autoplay}
            onClick={() => {
              saveAutoplay(kind, !autoplay)
              setAutoplay(!autoplay)
            }}
          >
            {t('pl.autoplay')}
            <span className="sw-sw" />
          </button>
        )}
        {canPip && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              togglePip()
              closeMenu()
            }}
          >
            <PlayerIcon name="pip" size={20} />
            {t('pl.pip')}
          </button>
        )}
      </>
    ) : null

  const showSpinner = spinner && waiting && failure === null
  const className = ['pl', embed && 'embed', !isVideo && 'audio', phone && 'phone', playing && 'playing', drag !== null && 'seeking'].filter(Boolean).join(' ')
  const centerIcon = ended ? 'replay' : playing ? 'pause' : 'play'
  const centerLabel = ended ? t('pl.replay') : playing ? t('pl.pause') : t('pl.play')
  const volumeIcon = volume.muted || volume.volume === 0 ? 'vol0' : 'vol'
  // On a phone: over a video, under the title of an audio file.
  const trio = (
    <span className="trio">
      <IconButton label={t('pl.back10')} icon="back10" size={30} onClick={() => seekBy(-10)} />
      <button type="button" className="big" aria-label={centerLabel} onClick={toggle}>
        <PlayerIcon name={centerIcon} size={32} />
      </button>
      <IconButton label={t('pl.fwd10')} icon="fwd10" size={30} onClick={() => seekBy(10)} />
    </span>
  )

  return (
    <div
      ref={root}
      className={className}
      tabIndex={-1}
      data-hidden={hidden || undefined}
      data-idle={hidden || undefined}
      onPointerMove={wake}
    >
      {isVideo ? (
        <video key={attempt} className="pl-video" {...mediaProps} poster={poster} playsInline>
          {subtitleTrack}
        </video>
      ) : (
        <>
          <audio key={attempt} {...mediaProps} />
          <div className="pl-audio">
            <span className="cover" aria-hidden="true">
              {poster ? <img src={poster} alt="" draggable={false} /> : <Icon name="music" size={96} />}
            </span>
            <h2>{info?.title || baseName(name)}</h2>
            {info?.artist && <p className="artist">{info.artist}</p>}
            {info?.album && <p className="album">{info.album}</p>}
            {phone && failure !== 'network' && <div className="pl-mid">{trio}</div>}
          </div>
        </>
      )}

      {failure === 'network' ? (
        <div className="pl-cant">
          <span className="tile" aria-hidden="true">
            <Icon name="wifioff" size={34} />
          </span>
          <h2>{t('pl.err_title')}</h2>
          <p>{t('pl.err_text')}</p>
          <button type="button" className="btn primary" onClick={retry}>
            {t('retry')}
          </button>
        </div>
      ) : (
        <>
          {isVideo && <div className="pl-surface" onPointerUp={onSurfacePointerUp} />}
          {flash && (
            <div key={flash.key} className={`pl-seek ${flash.zone}`} aria-hidden="true">
              <span className="rip" />
              <span className="lbl">
                {flash.zone === 'left' ? '−' : '+'}
                {t('pl.seconds', { n: flash.total })}
              </span>
            </div>
          )}
          {isVideo && cue && (
            <div className="pl-cue" lang={active?.lang ?? undefined}>
              <span>{cue}</span>
            </div>
          )}
          {showSpinner && <div className="pl-spin" role="status" aria-label={t('pl.buffering')} />}
          {resumed !== null && (
            <div className="pl-toast" role="status">
              {t('pl.resumed', { t: formatClock(resumed) })}
              <button
                type="button"
                onClick={() => {
                  seekTo(0)
                  setResumed(null)
                }}
              >
                {t('pl.start_over')}
              </button>
            </div>
          )}
          {countdown !== null && next && (
            <div className="pl-next" role="alertdialog" aria-label={t('pl.autoplay')}>
              <span className="name">{t('pl.next_in', { name: next.name, n: countdown })}</span>
              <span className="bar2" aria-hidden="true">
                <i />
              </span>
              <span className="row">
                <button type="button" onClick={() => setCountdown(null)}>
                  {t('files.cancel')}
                </button>
                <button type="button" className="primary" autoFocus onClick={() => go(next, true)}>
                  {t('pl.next')}
                </button>
              </span>
            </div>
          )}

          <div className="pl-mid">
            {phone && isVideo && trio}
            {!phone && isVideo && (
              <button type="button" className="big solo" aria-label={centerLabel} hidden={playing && !ended} onClick={toggle}>
                <PlayerIcon name={centerIcon} size={32} />
              </button>
            )}
          </div>

          <div ref={bar} className="pl-bar" onPointerDown={(event) => event.stopPropagation()}>
            <div
              ref={scrub}
              className={drag !== null ? 'pl-scrub drag' : 'pl-scrub'}
              role="slider"
              tabIndex={0}
              aria-label={t('pl.seek')}
              aria-valuemin={0}
              aria-valuemax={Math.floor(duration)}
              aria-valuenow={Math.floor(shown)}
              aria-valuetext={`${formatClock(shown)} / ${formatClock(duration)}`}
              onKeyDown={onScrubKeyDown}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId)
                setDrag(fractionAt(event))
              }}
              onPointerMove={(event) => {
                setHoverFraction(fractionAt(event))
                if (event.currentTarget.hasPointerCapture(event.pointerId)) setDrag(fractionAt(event))
              }}
              onPointerUp={(event) => {
                if (drag !== null) seekTo(fractionAt(event) * duration)
                setDrag(null)
              }}
              onPointerCancel={() => setDrag(null)}
            >
              <span className="buf" style={{ width: duration > 0 ? `${(buffered / duration) * 100}%` : 0 }} />
              <span className="pos" style={{ width: `${fraction * 100}%` }} />
              <span className="knob" style={{ left: `${fraction * 100}%` }} />
              <span className="pl-tip" style={{ left: `${(drag ?? hoverFraction) * 100}%` }} aria-hidden="true">
                {formatClock((drag ?? hoverFraction) * duration)}
              </span>
            </div>
            <div className="pl-row">
              {!phone && <IconButton label={centerLabel} icon={centerIcon} large onClick={toggle} />}
              {!isVideo && <IconButton label={t('pl.prev')} icon="skipp" disabled={!previous} onClick={() => go(previous, true)} />}
              {!phone && <IconButton label={t('pl.back10')} icon="back10" onClick={() => seekBy(-10)} />}
              {!phone && <IconButton label={t('pl.fwd10')} icon="fwd10" onClick={() => seekBy(10)} />}
              {!isVideo && <IconButton label={t('pl.next')} icon="skipn" disabled={!next} onClick={() => go(next, true)} />}
              {!phone && (
                <span className="pl-vol">
                  <IconButton label={volume.muted ? t('pl.unmute') : t('pl.mute')} icon={volumeIcon} onClick={() => setVolume((v) => ({ ...v, muted: !v.muted }))} />
                  <span className="slider">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      aria-label={t('pl.volume')}
                      value={volume.muted ? 0 : Math.round(volume.volume * 100)}
                      onChange={(event) => setVolume({ volume: Number(event.target.value) / 100, muted: false })}
                    />
                  </span>
                </span>
              )}
              <span className="time" aria-hidden="true">
                {formatClock(shown)} <span>/ {formatClock(duration)}</span>
              </span>
              <span className="gap" />
              {!phone && (
                <button type="button" className="spd" aria-label={t('pl.speed')} aria-haspopup="menu" aria-expanded={menu === 'speed'} onClick={(event) => openMenu('speed', event.currentTarget)}>
                  {speed === 1 ? '1×' : `${speed}×`}
                </button>
              )}
              {isVideo && tracks.length > 0 && <IconButton label={t('pl.subs')} icon="cc" pressed={active !== null} expanded={menu === 'subs'} onClick={(event) => openMenu('subs', event.currentTarget)} />}
              {phone && <IconButton label={t('pl.more')} icon="more" expanded={menu === 'more'} onClick={(event) => openMenu('more', event.currentTarget)} />}
              {!phone && canPip && <IconButton label={t('pl.pip')} icon="pip" pressed={pip} onClick={togglePip} />}
              {canFullscreen && <IconButton label={fullscreen ? t('pl.exit_fullscreen') : t('pl.fullscreen')} icon={fullscreen ? 'fullx' : 'full'} onClick={toggleFullscreen} />}
              {!phone && <IconButton label={t('pl.shortcuts')} icon="kbd" onClick={() => setHelp(true)} />}
            </div>
          </div>

          {opened && (
            <MenuPanel anchor={opened.button} onClose={closeMenu} label={menu === 'speed' ? t('pl.speed') : menu === 'subs' ? t('pl.subs') : t('pl.more')} menu={opened.which}>
              {menuItems}
            </MenuPanel>
          )}
          {help && <Shortcuts onClose={() => setHelp(false)} />}
        </>
      )}
      {pill && (
        <div className="pl-live" role="status">
          {pill}
        </div>
      )}
      <div className="sr-live" role="status" aria-live="polite">
        {announce}
      </div>
    </div>
  )
}
