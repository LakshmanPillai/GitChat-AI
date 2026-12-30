import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  BookOpen,
  Braces,
  Check,
  ChevronRight,
  Download,
  FileCode2,
  FolderGit2,
  GitBranch,
  Layers,
  LoaderCircle,
  Menu,
  PanelRightOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react'
import {
  api,
  exportChat,
  languageName,
  type Chat,
  type Conversation,
  type FileInfo,
  type Health,
  type Job,
  type Repo,
} from './api'
import { FileModal, RichText } from './Content'
import { Progress } from './Home'
import { CopyButton, Modal } from './ui'
import { Details, Sidebar } from './Panels'

type Props = {
  repo: Repo
  repos: Repo[]
  health?: Health | null
  job: Job | null
  open: (r: Repo | null) => void
  error: string
  refresh: () => void
  cancel: () => void
  remove: () => void
}

function Suggestions({ repo, ask }: { repo: Repo; ask: (s: string) => void }) {
  const lang = Object.keys(repo.languages).find(
    (l) => !['markdown', 'json', 'text', 'yaml', 'toml'].includes(l),
  )
  const questions = [
    [BookOpen, 'What does this repository do?'],
    [Layers, 'Explain the project architecture.'],
    [
      Braces,
      lang
        ? 'Where is the main ' + languageName(lang) + ' logic?'
        : 'Which technologies does it use?',
    ],
    [Terminal, repo.readme ? 'How do I run this project?' : 'What tests are available?'],
  ] as const
  return (
    <div className="suggestions">
      <img src="/logo.svg" alt="" width="38" />
      <h1>Ask about {repo.name.split('/')[1]}</h1>
      <p>Explore the codebase with answers linked to source files.</p>
      <div className="suggestList">
        {questions.map(([Icon, q]) => (
          <button key={q} onClick={() => ask(q)}>
            <Icon size={16} />
            {q}
            <ChevronRight className="ml-auto" size={15} />
          </button>
        ))}
      </div>
    </div>
  )
}

export default function Workspace({
  repo,
  repos,
  health,
  job,
  open,
  refresh,
  cancel,
  error,
  remove,
}: Props) {
  const base = '/repos/' + repo.id
  const [history, setHistory] = useState<Conversation[]>([])
  const [chat, setChat] = useState<Chat>()
  const [files, setFiles] = useState<FileInfo[]>([])
  const [file, showFile] = useState('')
  const [modal, setModal] = useState('')
  const [target, setTarget] = useState('')
  const [drawer, setDrawer] = useState('')
  const [hidden, hide] = useState(false)
  const [selected, select] = useState(-1)
  const [question, setQuestion] = useState('')
  const [pending, setPending] = useState('')
  const [loading, setLoading] = useState(false)
  const [issue, setIssue] = useState('')
  const abort = useRef<AbortController | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const busy = !!pending || loading || !!job
  const response = chat?.turns[selected]
  const fail = (e: Error) => setIssue(e.message)
  useEffect(() => {
    api<FileInfo[]>(base + '/tree')
      .then(setFiles)
      .catch(fail)
    api<Conversation[]>(base + '/chats')
      .then(setHistory)
      .catch(fail)
    return () => abort.current?.abort()
  }, [base])
  useEffect(() => {
    if (chat || pending || issue) bottom.current?.scrollIntoView({ block: 'end' })
  }, [chat, pending, issue])
  function showDetails(i = selected) {
    select(i)
    hide(false)
    if (matchMedia('(max-width: 1099px)').matches) setDrawer('right')
  }
  function home() {
    if (!job) {
      abort.current?.abort()
      open(null)
    }
  }
  function dialog(s: string) {
    setDrawer('')
    setModal(s)
  }
  function view(path: string) {
    setDrawer('')
    showFile(path)
  }
  async function navigate(id?: string) {
    setDrawer('')
    setIssue('')
    setLoading(true)
    try {
      const next = id ? await api<Chat>(base + '/chats/' + id) : undefined
      setChat(next)
      select(next ? next.turns.length - 1 : -1)
      setQuestion('')
      requestAnimationFrame(() => input.current?.focus())
    } catch (e) {
      fail(e as Error)
    } finally {
      setLoading(false)
    }
  }
  async function ask(text: string, regenerate = false) {
    const q = text.trim()
    if (!q || busy) return
    const controller = new AbortController()
    abort.current = controller
    setPending(q)
    setIssue('')
    if (!regenerate) setQuestion('')
    try {
      const result = await api<Chat>(
        base + '/chat',
        'POST',
        { question: q, conversation_id: chat?.id, regenerate },
        controller.signal,
      )
      setChat(result)
      const { id, title, updated } = result
      setHistory((old) => [{ id, title, updated }, ...old.filter((h) => h.id !== id)])
      select(result.turns.length - 1)
      hide(false)
    } catch (e) {
      if (!controller.signal.aborted) fail(e as Error)
      if (!regenerate) setQuestion(q)
    } finally {
      setPending('')
      abort.current = null
      requestAnimationFrame(() => input.current?.focus())
    }
  }
  async function destroy() {
    setLoading(true)
    try {
      if (modal === 'Delete index') {
        await api(base, 'DELETE')
        remove()
      } else {
        const id = modal === 'Delete conversation' ? target : ''
        await api(base + '/chats' + (id ? '/' + id : ''), 'DELETE')
        setHistory((old) => (id ? old.filter((x) => x.id !== id) : []))
        if (!id || chat?.id === id) {
          setChat(undefined)
          select(-1)
          setQuestion('')
        }
      }
    } catch (e) {
      fail(e as Error)
    } finally {
      setLoading(false)
      dialog('')
    }
  }

  const left = (
    <Sidebar
      repo={repo}
      active={chat?.id}
      files={files}
      history={history}
      busy={busy}
      home={home}
      navigate={navigate}
      showFile={view}
      modal={dialog}
      trash={(id) => {
        setTarget(id)
        dialog('Delete conversation')
      }}
    />
  )
  const details = (
    <Details
      repo={repo}
      sources={response?.sources}
      hide={() => hide(true)}
      showFile={view}
      overview={() => select(-1)}
      current={response?.commit === repo.commit}
      drawer={drawer === 'right'}
    />
  )
  return (
    <div className="workspace">
      <aside aria-label="Navigation" className="left">
        {left}
      </aside>
      <main className="chat">
        <header className="bar">
          <button
            className="icon hamburger"
            aria-label="Open navigation"
            onClick={() => setDrawer('left')}
          >
            <Menu size={18} />
          </button>
          <button
            className="plain context"
            title="Repository overview"
            onClick={() => showDetails(-1)}
          >
            <FolderGit2 size={16} />
            <span className="truncate">{repo.name}</span>
          </button>
          <span className="branch">
            <GitBranch size={13} />
            {repo.branch}
          </span>
          <div className="flex ml-auto items-center gap-1">
            {chat && (
              <button
                className="icon"
                aria-label="Export Markdown"
                title="Export Markdown"
                onClick={() => exportChat(repo, chat)}
              >
                <Download size={17} />
              </button>
            )}
            <button
              className={'icon showDetails ' + (hidden ? '' : 'whenSmall')}
              aria-label="Open details"
              title="Open details"
              onClick={() => showDetails()}
            >
              <PanelRightOpen size={17} />
            </button>
          </div>
        </header>
        <div className="feed" aria-live="polite">
          <div className="thread">
            {loading && <p className="muted">Loading…</p>}
            {!chat && !busy && !issue && <Suggestions repo={repo} ask={ask} />}
            {chat?.turns.map((t, i) => (
              <article className="turn" key={chat.id + i}>
                <div className="question">{t.question}</div>
                <div className="byline">
                  <img width={23} alt="" src="/logo.svg" />
                  {t.mode === 'search' ? 'Source search' : 'GitChat'}
                </div>
                <RichText text={t.answer} />
                <div className="actions">
                  <button
                    className={'plain refs ' + (selected === i && !hidden ? 'chosen' : '')}
                    onClick={() => showDetails(i)}
                  >
                    <FileCode2 size={14} />
                    {t.sources.length} {t.sources.length === 1 ? 'source' : 'sources'}
                  </button>
                  <CopyButton label="Copy answer" text={t.answer} />
                  {i === chat.turns.length - 1 && (
                    <button
                      className="icon"
                      aria-label="Regenerate"
                      title="Regenerate"
                      disabled={busy}
                      onClick={() => ask(t.question, true)}
                    >
                      <RotateCcw size={15} />
                    </button>
                  )}
                </div>
              </article>
            ))}
            {pending && (
              <div role="status">
                {chat?.turns.at(-1)?.question !== pending && (
                  <div className="question">{pending}</div>
                )}
                <div className="byline">
                  <LoaderCircle className="animate-spin" size={17} />
                  Searching code and preparing a response…
                </div>
              </div>
            )}
            {(issue || error) && (
              <p className="error" role="alert">
                {issue || error}
              </p>
            )}
            <div ref={bottom} />
          </div>
        </div>
        <div className="composerArea">
          {job && <Progress job={job} cancel={cancel} />}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              ask(question)
            }}
          >
            <textarea
              ref={input}
              aria-label="Ask about this repository"
              placeholder="Ask about this repository…"
              rows={2}
              value={question}
              maxLength={3000}
              disabled={busy}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  ask(question)
                }
              }}
            />
            {pending ? (
              <button
                className="send"
                type="button"
                aria-label="Stop generating"
                onClick={() => abort.current?.abort()}
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                disabled={!question.trim() || busy}
                className="send"
                aria-label="Send question"
              >
                <ArrowUp size={18} />
              </button>
            )}
          </form>
          <div className="hint">
            {health?.mode === 'search'
              ? 'Local search only · Gemini key missing'
              : 'Verify answers against the linked source files.'}
          </div>
        </div>
      </main>
      {!hidden && (
        <aside className="right" aria-label="Details">
          {details}
        </aside>
      )}
      {drawer && (
        <Modal
          kind={'drawer ' + drawer + 'Drawer'}
          title={drawer === 'left' ? 'Navigation' : response ? 'Sources' : 'Repository overview'}
          close={() => setDrawer('')}
        >
          {drawer === 'left' ? left : details}
        </Modal>
      )}
      {file && <FileModal base={base} path={file} close={() => showFile('')} />}
      {modal && (
        <Modal title={modal} close={() => dialog('')}>
          <div className="modalContent">
            {modal === 'Switch repository' ? (
              <>
                {repos.map((r) => (
                  <button
                    className="row"
                    key={r.id}
                    onClick={() => {
                      dialog('')
                      open(r)
                    }}
                  >
                    <FolderGit2 size={16} />
                    <span className="truncate">{r.name}</span>
                    {r.id === repo.id && <Check size={15} className="ml-auto" />}
                  </button>
                ))}
                <button className="row" onClick={home}>
                  <Plus size={16} />
                  Analyze another repository
                </button>
              </>
            ) : modal === 'Repository settings' ? (
              <>
                <h3>{repo.name}</h3>
                <p className="muted text-xs mt-1 mb-4">
                  Indexed {new Date(repo.indexed_at).toLocaleString()} · {repo.chunks} chunks
                </p>
                <button
                  className="row"
                  onClick={() => {
                    dialog('')
                    refresh()
                  }}
                >
                  <RefreshCw size={16} />
                  Refresh index
                </button>
                <button className="row danger" onClick={() => dialog('Clear history')}>
                  <Trash2 size={16} />
                  Clear history for this repository
                </button>
                <button className="row danger" onClick={() => dialog('Delete index')}>
                  <Trash2 size={16} />
                  Delete local index and history
                </button>
              </>
            ) : (
              <>
                <p>
                  {modal === 'Delete index'
                    ? 'Remove all indexed files and conversations for ' +
                      repo.name +
                      ' from this device?'
                    : modal === 'Clear history'
                      ? 'Remove every conversation for ' + repo.name + '?'
                      : 'Permanently delete this conversation?'}
                </p>
                <div className="flex justify-end gap-2 mt-5">
                  <button className="plain" onClick={() => dialog('')}>
                    Cancel
                  </button>
                  <button disabled={loading} className="primary destructive" onClick={destroy}>
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
