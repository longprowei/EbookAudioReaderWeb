import { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Pause,
  Play,
  Square,
} from 'lucide-react'
import { beginning, type Book, type Mark } from './lib/books'
import { mark, setMark } from './lib/storage'
import { passages } from './lib/passages'
import { Player, type PlayerState } from './lib/player'

const pageSize = 40
export function Reader({
  book,
  player,
  state,
  voice,
  report,
}: {
  book: Book
  player: Player
  state: PlayerState
  voice: string
  report: (error: string) => void
}) {
  const [pos, setPos] = useState<Mark>(beginning),
    [loaded, setLoaded] = useState(false)
  const [listening, setListening] = useState<Mark>()
  const [selected, setSelected] = useState<number>()
  const [restore, setRestore] = useState<number>()
  const playRequest = useRef(0)
  const container = useRef<HTMLDivElement>(null)
  const chapter = book.chapters[pos.chapter],
    page = Math.floor(pos.paragraph / pageSize)
  useEffect(() => {
    let alive = true
    Promise.all([mark(book.id, 'read'), mark(book.id, 'listen')])
      .then(([read, listen]) => {
        if (!alive) return
        if (read) {
          setPos(read)
          if (read.paragraph) setRestore(read.paragraph)
        }
        setListening(listen)
        setLoaded(true)
      })
      .catch(() => report('Could not restore reading positions.'))
    return () => {
      alive = false
      playRequest.current++
    }
  }, [book.id, report])
  useEffect(() => {
    if (restore === undefined || !loaded) return
    container.current
      ?.querySelector('[data-para="' + restore + '"]')
      ?.scrollIntoView({ block: 'center' })
    setRestore(undefined)
  }, [restore, loaded])
  function remember(ch: number, paragraph: number) {
    const reading = { ...beginning, chapter: ch, paragraph }
    setPos(reading)
    void setMark(book.id, 'read', reading).catch(() =>
      report('Reading position could not be saved.'),
    )
  }
  useEffect(() => {
    if (!loaded) return
    let previous = pos.paragraph
    const scroll = () => {
      const elements =
        container.current?.querySelectorAll<HTMLElement>('[data-para]')
      const first =
        elements &&
        Array.from(elements).find(
          (el) => el.getBoundingClientRect().bottom > 100,
        )
      if (
        first &&
        first.getBoundingClientRect().top < window.innerHeight &&
        Number(first.dataset.para) !== previous
      ) {
        previous = Number(first.dataset.para)
        remember(pos.chapter, previous)
      }
    }
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [loaded, book.id, pos.chapter, page])
  function move(ch: number, p: number) {
    setSelected(undefined)
    remember(ch, p)
    setRestore(p)
  }
  function play(start: Mark) {
    playRequest.current++
    setListening(start)
    player.start(passages(book, start), voice)
  }
  async function resumeSaved() {
    const request = ++playRequest.current
    try {
      const saved = await mark(book.id, 'listen')
      if (request === playRequest.current) play(saved ?? listening ?? beginning)
    } catch {
      report('Could not load the saved listening position.')
    }
  }
  const current = state.preview ? undefined : state.pos
  const busy = ['playing', 'loading', 'paused'].includes(state.phase)
  const selectedHere =
    selected !== undefined && Math.floor(selected / pageSize) === page
  if (!loaded) return <p>Opening book…</p>
  return (
    <>
      <header className="page-title">
        <div>
          <h1>{book.title}</h1>
          <p>
            {book.format === 'epub'
              ? [book.author, book.language, 'EPUB'].filter(Boolean).join(' · ')
              : book.subtitle ||
                [book.language, book.encoding?.toUpperCase()]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
        </div>
      </header>
      <article className="reader-panel">
        <div className="reader-toolbar">
          <label>
            <BookOpen size={17} />
            <select
              aria-label="Current chapter"
              value={pos.chapter}
              onChange={(e) => move(Number(e.target.value), 0)}
            >
              {book.chapters.map((c, i) => (
                <option key={i} value={i}>
                  {c.title ?? 'Opening pages'}
                </option>
              ))}
            </select>
          </label>
          <span>
            {pos.chapter + 1} / {book.chapters.length}
          </span>
        </div>
        <div
          className="prose"
          ref={container}
          lang={book.language === 'Chinese' ? 'zh' : 'en'}
        >
          <h2>{chapter.title ?? book.title}</h2>
          {chapter.paragraphs
            .slice(page * pageSize, (page + 1) * pageSize)
            .map((p, i) => {
              const n = page * pageSize + i,
                speaking =
                  current?.chapter === pos.chapter &&
                  current.paragraph === n &&
                  state.phase === 'playing'
              return (
                <div
                  key={pos.chapter + ':' + n}
                  className={
                    'passage ' +
                    (selected === n ? 'selected ' : '') +
                    (speaking ? 'speaking' : '')
                  }
                >
                  <button
                    data-para={n}
                    aria-pressed={selected === n}
                    onClick={() => {
                      setSelected(n)
                      remember(pos.chapter, n)
                    }}
                  >
                    {p}
                  </button>
                  {selected === n && (
                    <button
                      className="inline-listen"
                      onClick={() =>
                        play({
                          ...beginning,
                          chapter: pos.chapter,
                          paragraph: n,
                        })
                      }
                    >
                      <Headphones size={15} /> Listen from here
                    </button>
                  )}
                </div>
              )
            })}
          {!chapter.paragraphs.length && <p>This heading has no body text.</p>}
        </div>
        <div className="reader-pagination">
          <button
            disabled={!pos.chapter && !page}
            onClick={() =>
              page
                ? move(pos.chapter, (page - 1) * pageSize)
                : move(
                    pos.chapter - 1,
                    Math.max(
                      0,
                      Math.floor(
                        (book.chapters[pos.chapter - 1].paragraphs.length - 1) /
                          pageSize,
                      ),
                    ) * pageSize,
                  )
            }
          >
            <ChevronLeft size={16} /> Previous
          </button>
          <button
            disabled={
              pos.chapter === book.chapters.length - 1 &&
              (page + 1) * pageSize >= chapter.paragraphs.length
            }
            onClick={() =>
              (page + 1) * pageSize < chapter.paragraphs.length
                ? move(pos.chapter, (page + 1) * pageSize)
                : move(pos.chapter + 1, 0)
            }
          >
            Next <ChevronRight size={16} />
          </button>
        </div>
      </article>
      <section className="playbar">
        <div className="player-heading">
          <span className="player-icon">
            <Headphones size={20} />
          </span>
          <div>
            <strong>
              {busy && current
                ? 'Chapter ' +
                  (current.chapter + 1) +
                  ' · Paragraph ' +
                  (current.paragraph + 1)
                : 'Narration'}
            </strong>
            <p role="status">
              {state.message ||
                (state.phase === 'playing'
                  ? 'Playing · Google WaveNet'
                  : state.phase === 'paused'
                    ? 'Paused'
                    : selectedHere
                      ? 'Paragraph selected'
                      : 'Tap a paragraph to listen.')}
            </p>
          </div>
        </div>
        <div className="controls">
          {state.phase === 'playing' ? (
            <button className="primary" onClick={() => player.pause()}>
              <Pause size={16} /> Pause
            </button>
          ) : state.phase === 'paused' ? (
            <button className="primary" onClick={() => void player.resume()}>
              <Play size={16} /> Resume
            </button>
          ) : (
            !busy && (
              <button
                className="primary"
                onClick={() => {
                  if (listening) void resumeSaved()
                  else
                    play({
                      ...beginning,
                      chapter: pos.chapter,
                      paragraph: selectedHere ? selected! : pos.paragraph,
                    })
                }}
              >
                <Play size={16} />
                {listening ? 'Resume listening' : 'Play'}
              </button>
            )
          )}
          {busy && (
            <button className="secondary" onClick={() => player.stop()}>
              <Square size={15} /> Stop
            </button>
          )}
          {busy &&
            current &&
            (current.chapter !== pos.chapter ||
              Math.floor(current.paragraph / pageSize) !== page) && (
              <button
                className="secondary"
                onClick={() => move(current.chapter, current.paragraph)}
              >
                Show passage
              </button>
            )}
        </div>
      </section>
    </>
  )
}
