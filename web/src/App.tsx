import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AudioLines,
  BookOpen,
  BookOpenText,
  ChevronRight,
  FileText,
  Headphones,
  LibraryBig,
  ListFilter,
  LockKeyhole,
  MonitorSmartphone,
  Plus,
  Search,
  Volume2,
  X,
} from 'lucide-react'
import { beginning, bookDetails, sectionCount, type Book } from './lib/books'
import { importBook } from './lib/importBook'
import {
  loadBooks,
  saveBook,
  setting,
  setSetting,
  setMark,
} from './lib/storage'
import { voices } from './lib/passages'
import { Player, type PlayerState } from './lib/player'
import { Reader } from './Reader'

const images = ['/mountains.webp', '/window.webp', '/shore.webp']
type Tab = 'Library' | 'Reader' | 'Voice studio'
const navigation = [
  { name: 'Library', icon: LibraryBig },
  { name: 'Reader', icon: BookOpen },
  { name: 'Voice studio', icon: AudioLines },
] as const
export type VoiceChoice = 'Automatic' | 'Chinese' | 'English'

function BookCover({ book }: { book: Book }) {
  const [url, setUrl] = useState('')
  const image = book.coverImage
  useEffect(() => {
    if (!image) return
    const source = URL.createObjectURL(
      new Blob([image.bytes], { type: image.mime }),
    )
    setUrl(source)
    return () => URL.revokeObjectURL(source)
  }, [image])

  if (url) {
    return (
      <img
        className="epub-cover"
        src={url}
        alt=""
        loading="lazy"
        onError={() => setUrl('')}
      />
    )
  }
  return (
    <div className={'cover cover-' + book.cover} aria-hidden="true">
      <img alt="" src={images[book.cover]} />
      <div className="cover-spine" />
      <div className="cover-type">{book.title}</div>
      <span className="cover-seal">文</span>
    </div>
  )
}

export default function App() {
  const [tab, setTab] = useState<Tab>('Library')
  const [books, setBooks] = useState<Book[]>([])
  const [activeId, setActiveId] = useState('')
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState('Recent')
  const [voice, setVoice] = useState<VoiceChoice>('Automatic')
  const [online, setOnline] = useState(navigator.onLine)
  const [state, setState] = useState<PlayerState>({
    phase: 'idle',
    message: '',
    preview: false,
  })
  const playingBook = useRef('')
  const [player] = useState(
    () =>
      new Player(setState, (pos) => {
        if (playingBook.current)
          void setMark(playingBook.current, 'listen', pos).catch(() =>
            setError(
              'Listening position could not be saved. Check device storage.',
            ),
          )
      }),
  )
  const active = books.find((b) => b.id === activeId) ?? books[0]
  useEffect(() => {
    Promise.all([loadBooks(), setting('lastBook'), setting('voice')])
      .then(([items, id, choice]) => {
        setBooks(items)
        setActiveId(id ?? items[0]?.id)
        if (choice === 'Chinese' || choice === 'English') setVoice(choice)
      })
      .catch(() =>
        setError(
          'Local storage is unavailable. Open this app over HTTPS or localhost and allow this site to store data in your browser.',
        ),
      )
      .finally(() => setReady(true))
    const connectivity = () => setOnline(navigator.onLine)
    const leaving = () => player.stop()
    window.addEventListener('online', connectivity)
    window.addEventListener('offline', connectivity)
    window.addEventListener('pagehide', leaving)
    return () => {
      window.removeEventListener('online', connectivity)
      window.removeEventListener('offline', connectivity)
      window.removeEventListener('pagehide', leaving)
      player.stop()
    }
  }, [player])
  function persist(key: string, value: string) {
    void setSetting(key, value).catch(() =>
      setError('Device storage could not save this preference.'),
    )
  }
  function navigate(next: Tab) {
    if (tab !== next) player.stop()
    setTab(next)
    window.scrollTo(0, 0)
  }
  function open(book: Book) {
    player.stop()
    playingBook.current = book.id
    setActiveId(book.id)
    persist('lastBook', book.id)
    navigate('Reader')
  }
  function selectTab(next: Tab) {
    if (next === 'Reader' && active) open(active)
    else navigate(next)
  }
  const visible = books
    .filter((b) =>
      (b.title + ' ' + bookDetails(b))
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      order === 'Title' ? a.title.localeCompare(b.title) : b.added - a.added,
    )
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-symbol">
            <BookOpenText size={24} />
          </span>
          <div>
            <b>Ink &amp; Echo</b>
            <small>Ebook Audio Reader</small>
          </div>
        </div>
        <nav aria-label="Workspace">
          {navigation.map(({ name, icon: Icon }) => (
            <button
              key={name}
              aria-current={tab === name ? 'page' : undefined}
              className={tab === name ? 'current' : ''}
              onClick={() => selectTab(name)}
            >
              <Icon size={19} />
              {name}
            </button>
          ))}
        </nav>
        <div className="device">
          <MonitorSmartphone size={18} />
          <div>
            Local workspace<small>Saved on this device</small>
          </div>
        </div>
      </aside>
      <main>
        <div className="topline">
          <span>Workspace</span>
          <ChevronRight size={13} />
          <b>{tab}</b>
          <span className="private">
            <LockKeyhole size={13} /> Personal library
          </span>
        </div>
        {!online && (
          <p className="notice" role="status">
            Offline · Reading and saved passages are available in this session.
          </p>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        {tab === 'Library' && (
          <>
            <header className="page-title">
              <div>
                <h1>My library</h1>
                <p>Books saved on this device.</p>
              </div>
              <button className="primary" onClick={() => setImporting(true)}>
                <Plus size={17} /> Import Book
              </button>
            </header>
            {active && (
              <section
                className={'feature feature-' + active.cover}
                style={{ backgroundImage: 'url(' + images[active.cover] + ')' }}
              >
                <div className="feature-content">
                  <div className="eyebrow">
                    <BookOpen size={14} /> Reading desk
                  </div>
                  <h2 lang={active.language === 'Chinese' ? 'zh' : 'en'}>
                    {active.title}
                  </h2>
                  {(active.author || active.subtitle) && (
                    <p>{active.author || active.subtitle}</p>
                  )}
                  <button onClick={() => open(active)}>
                    <BookOpen size={16} /> Open reader{' '}
                    <ChevronRight size={15} />
                  </button>
                </div>
              </section>
            )}
            <section className="shelf">
              <div className="shelf-head">
                <h2>
                  Bookshelf <small>{books.length}</small>
                </h2>
                <div className="shelf-tools">
                  <label className="search">
                    <Search size={16} />
                    <input
                      aria-label="Search books"
                      placeholder="Search books"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <label className="sort">
                    <ListFilter size={16} />
                    <select
                      aria-label="Sort books"
                      value={order}
                      onChange={(e) => setOrder(e.target.value)}
                    >
                      <option>Recent</option>
                      <option>Title</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="book-grid">
                {visible.map((book) => (
                  <button
                    key={book.id}
                    className="book-card"
                    onClick={() => open(book)}
                  >
                    <div className={'book-stage stage-' + book.cover}>
                      <BookCover book={book} />
                    </div>
                    <div className="card-info">
                      <div className="meta">
                        {book.language} <i />{' '}
                        {book.sample
                          ? 'Sample TXT'
                          : book.format === 'epub'
                            ? 'EPUB'
                            : 'TXT'}
                      </div>
                      <h3>{book.title}</h3>
                      {bookDetails(book) && <p>{bookDetails(book)}</p>}
                      <div className="card-foot">
                        <span>
                          <BookOpen size={14} />
                          {sectionCount(book)}
                        </span>
                        <ChevronRight size={15} />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              {!visible.length && (
                <p>{ready ? 'No matching books.' : 'Opening your library…'}</p>
              )}
            </section>
          </>
        )}
        {tab === 'Reader' && active && (
          <Reader
            key={active.id}
            book={active}
            player={player}
            state={state}
            voice={voices[voice === 'Automatic' ? active.language : voice]}
            report={setError}
          />
        )}
        {tab === 'Voice studio' && (
          <Studio
            voice={voice}
            active={active}
            choose={(v) => {
              player.stop()
              setVoice(v)
              persist('voice', v)
            }}
            player={player}
            state={state}
          />
        )}
      </main>
      {importing && (
        <ImportDialog
          close={() => setImporting(false)}
          complete={async (book) => {
            try {
              await saveBook(book)
            } catch {
              throw new Error(
                'Could not save the book. Check available browser storage.',
              )
            }
            setBooks((items) => [book, ...items])
            setQuery('')
            setImporting(false)
            open(book)
          }}
        />
      )}
    </div>
  )
}

function ImportDialog({
  close,
  complete,
}: {
  close: () => void
  complete: (b: Book) => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [encoding, setEncoding] = useState('auto')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={(event) => (busy ? event.preventDefault() : close())}
    >
      <div className="dialog-head">
        <h2>Import Book</h2>
        <button
          className="icon"
          aria-label="Close import"
          disabled={busy}
          onClick={close}
        >
          <X size={20} />
        </button>
      </div>
      <p>Choose a TXT or DRM-free EPUB. Books are imported on this device.</p>
      <details className="encoding-options">
        <summary>TXT encoding</summary>
        <label className="field">
          Text encoding
          <select
            value={encoding}
            onChange={(e) => setEncoding(e.target.value)}
          >
            <option value="auto">Detect automatically</option>
            <option value="utf-8">UTF-8</option>
            <option value="gb18030">GBK / GB18030</option>
            <option value="big5">Big5</option>
            <option value="utf-16le">UTF-16 LE</option>
          </select>
        </label>
      </details>
      <label className="file-button primary">
        <FileText size={17} />
        {busy ? 'Importing…' : 'Choose book file'}
        <input
          type="file"
          accept=".txt,.epub,text/plain,application/epub+zip"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            setBusy(true)
            setError('')
            try {
              await complete(await importBook(file, encoding))
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Import failed. Check available storage.',
              )
              setBusy(false)
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </dialog>
  )
}

function Studio({
  voice,
  active,
  choose,
  player,
  state,
}: {
  voice: VoiceChoice
  active?: Book
  choose: (v: VoiceChoice) => void
  player: Player
  state: PlayerState
}) {
  const [signed, setSigned] = useState(false),
    [password, setPassword] = useState(''),
    [feedback, setFeedback] = useState('')
  const language =
    voice === 'Automatic' ? (active?.language ?? 'Chinese') : voice
  useEffect(() => {
    fetch('/api/session')
      .then(async (r) => setSigned((await r.json()).signedIn))
      .catch(() => setFeedback('Start the local API to sign in.'))
  }, [])
  async function session(e: FormEvent) {
    e.preventDefault()
    try {
      const r = await fetch(signed ? '/api/logout' : '/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Folio-Request': '1' },
        body: signed ? undefined : JSON.stringify({ password }),
      })
      if (!r.ok)
        throw Error(
          r.status === 401
            ? 'Incorrect owner password.'
            : r.status === 429
              ? 'Too many attempts. Try again in one minute.'
              : 'Configure the owner password on the API server.',
        )
      setSigned(!signed)
      setFeedback('')
      if (signed) player.stop()
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to connect.')
    } finally {
      setPassword('')
    }
  }
  return (
    <>
      <header className="page-title">
        <div>
          <h1>Voice studio</h1>
          <p>Choose and preview your cloud narration voice.</p>
        </div>
      </header>
      <section className="panel">
        <div className="panel-heading">
          <Headphones />
          <h2>Narration voice</h2>
        </div>
        <p>Google Cloud Text-to-Speech · WaveNet</p>
        <label className="field">
          Language
          <select
            aria-label="Language"
            value={voice}
            onChange={(e) => choose(e.target.value as VoiceChoice)}
          >
            <option value="Automatic">Match book language</option>
            <option value="Chinese">Mandarin Chinese</option>
            <option value="English">English (US)</option>
          </select>
        </label>
        <p className="voice-id">{voices[language]}</p>
        <button
          className="primary"
          onClick={() =>
            player.start(
              [
                {
                  ...beginning,
                  text:
                    language === 'Chinese'
                      ? '清晨，山间的第一缕阳光照进了窗子。'
                      : 'Morning light crossed the windowsill.',
                },
              ][Symbol.iterator](),
              voices[language],
              true,
            )
          }
        >
          <Volume2 size={17} /> Preview voice
        </button>
        {state.preview && (
          <div className="studio-state" role="status">
            {state.message || state.phase}
            {state.phase === 'paused' && (
              <button onClick={() => void player.resume()}>Resume</button>
            )}
            {['loading', 'playing', 'paused'].includes(state.phase) && (
              <button onClick={() => player.stop()}>Stop</button>
            )}
          </div>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <LockKeyhole />
          <h2>Owner account</h2>
        </div>
        <p>
          {signed
            ? 'Signed in on this browser.'
            : 'Sign in to generate new audio. Reading and cached replay work locally.'}
        </p>
        <form onSubmit={session}>
          {!signed && (
            <label className="field">
              Owner password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          <button className="secondary">
            {signed ? 'Sign out' : 'Sign in'}
          </button>
        </form>
        {feedback && <p role="status">{feedback}</p>}
      </section>
    </>
  )
}
