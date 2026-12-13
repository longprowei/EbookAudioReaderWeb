import type { Mark } from './books'
import { cache, cached } from './storage'
export type Segment = Mark & { text: string }
type Phase = 'idle' | 'loading' | 'playing' | 'paused' | 'error' | 'finished'
export interface PlayerState {
  phase: Phase
  pos?: Mark
  message: string
  preview: boolean
}

async function audioFor(text: string, voice: string, signal: AbortSignal) {
  const key = ['google-cloud-tts-v1', voice, 'MP3:rate=1', text]
  const hit = await cached(key)
  if (hit) return hit instanceof Blob ? hit : new Blob([hit], { type: 'audio/mpeg' })
  if (!navigator.onLine)
    throw Error('Offline. This passage has no saved audio yet.')
  const response = await fetch('/api/narrate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Folio-Request': '1',
    },
    body: JSON.stringify({ text, voice }),
    signal,
  })
  if (response.status === 401)
    throw Error(
      'Sign in to your owner account in Voice studio to generate audio.',
    )
  if (response.status === 429)
    throw Error(
      'Narration limit reached. Try later or check the daily character budget.',
    )
  if (
    !response.ok ||
    !response.headers.get('content-type')?.startsWith('audio/')
  )
    throw Error(
      'Cloud narration is unavailable. Check the API, Google credentials, billing and quota.',
    )
  // ArrayBuffer works in WebKit stores that reject blob-backed IndexedDB writes.
  const audio = await response.arrayBuffer()
  if (!audio.byteLength) throw Error('The narration service returned empty audio.')
  await cache(key, audio)
  return new Blob([audio], { type: 'audio/mpeg' })
}

// One media element and one generation own every request and media callback.
export class Player {
  private element = new Audio()
  private sequence = 0
  private abort?: AbortController
  private url = ''
  private state: PlayerState = { phase: 'idle', message: '', preview: false }
  constructor(
    private change: (s: PlayerState) => void,
    private progress: (pos: Mark) => void,
  ) {}
  private emit(phase: Phase, message = '') {
    this.state = { ...this.state, phase, message }
    this.change(this.state)
  }
  private remember() {
    if (
      !this.state.preview &&
      this.state.pos &&
      this.url &&
      this.element.readyState >= 1
    )
      this.progress({ ...this.state.pos, seconds: this.element.currentTime })
  }
  private clearMedia() {
    const a = this.element
    a.onended =
      a.ontimeupdate =
      a.onloadedmetadata =
      a.onerror =
      a.onpause =
      a.onplaying =
        null
    a.pause()
    a.removeAttribute('src')
    a.load()
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = ''
  }
  stop() {
    this.remember()
    this.sequence++
    this.abort?.abort()
    this.clearMedia()
    this.state = { phase: 'idle', message: '', preview: false }
    this.change(this.state)
  }
  pause() {
    this.element.pause()
    this.remember()
    this.emit('paused')
  }
  async resume() {
    const generation = this.sequence
    try {
      await this.element.play()
    } catch {
      if (generation === this.sequence)
        this.emit('paused', 'Tap Resume to allow audio playback.')
    }
  }
  start(iterator: Iterator<Segment>, voice: string, preview = false) {
    this.stop()
    const generation = this.sequence
    const abort = new AbortController()
    this.abort = abort
    this.state.preview = preview
    const next = async () => {
      if (generation !== this.sequence) return
      this.clearMedia()
      const item = iterator.next()
      if (item.done) {
        this.emit('finished', preview ? 'Preview complete.' : 'End of book.')
        return
      }
      const { text, ...pos } = item.value
      this.state.pos = pos
      this.emit('loading', 'Preparing audio…')
      try {
        const audio = await audioFor(text, voice, abort.signal)
        if (generation !== this.sequence) return
        const el = this.element
        this.url = URL.createObjectURL(audio)
        const current = this.url
        const active = () =>
          generation === this.sequence && this.url === current
        let lastSaved = -1
        el.onloadedmetadata = () => {
          if (active() && pos.seconds > 0)
            el.currentTime = Math.min(
              pos.seconds,
              Math.max(0, el.duration - 0.15),
            )
        }
        el.onplaying = () => {
          if (active()) {
            this.emit('playing')
            this.remember()
          }
        }
        el.onpause = () => {
          if (active() && !el.ended && this.state.phase === 'playing') {
            this.remember()
            this.emit('paused')
          }
        }
        el.ontimeupdate = () => {
          const second = Math.floor(el.currentTime)
          if (active() && !el.ended && second !== lastSaved) {
            this.remember()
            lastSaved = second
          }
        }
        el.onended = () => {
          if (active() && el.ended) void next()
        }
        el.onerror = () => {
          if (active())
            this.emit(
              'error',
              'The audio could not be played. Try this passage again.',
            )
        }
        el.src = current
        try {
          await el.play()
        } catch (error) {
          if (
            active() &&
            error instanceof DOMException &&
            error.name === 'NotAllowedError'
          )
            this.emit('paused', 'Audio is ready. Tap Resume to play.')
          else throw error
        }
      } catch (error) {
        if (generation === this.sequence)
          this.emit(
            'error',
            error instanceof Error
              ? error.message
              : 'Unable to load narration.',
          )
      }
    }
    void next()
  }
}
