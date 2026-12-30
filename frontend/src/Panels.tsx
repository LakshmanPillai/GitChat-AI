import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  FileText,
  Files,
  GitBranch,
  GitFork,
  MessageSquare,
  PanelRightClose,
  Settings2,
  SquarePen,
  Star,
  Trash2,
} from 'lucide-react'
import { languageName, type Conversation, type FileInfo, type Repo, type Source } from './api'
import { Brand, CopyButton, Theme } from './ui'
import { Code, Tree } from './Content'
import { useState } from 'react'

export function Sidebar({
  repo,
  history,
  active,
  files,
  busy,
  home,
  navigate,
  showFile,
  modal,
  trash,
}: {
  repo: Repo
  history: Conversation[]
  active?: string
  files: FileInfo[]
  busy: boolean
  home: () => void
  navigate: (id?: string) => void
  showFile: (s: string) => void
  modal: (s: string) => void
  trash: (id: string) => void
}) {
  const [expanded, set] = useState(true)
  return (
    <div className="leftInner">
      <div className="leftLogo">
        <Brand home={home} />
      </div>
      <button className="switch" disabled={busy} onClick={() => modal('Switch repository')}>
        <BookOpen size={16} />
        <span className="truncate">{repo.name}</span>
        <ChevronDown className="ml-auto" size={14} />
      </button>
      <button className="plain new" onClick={() => navigate()} disabled={busy}>
        <SquarePen size={16} />
        New conversation
      </button>
      <section className="recent">
        <h3>Conversations</h3>
        <div className="overflow-auto">
          {history.length ? (
            history.map((c) => (
              <div className={'historyItem ' + (active === c.id ? 'active' : '')} key={c.id}>
                <button
                  disabled={busy}
                  title={c.title}
                  onClick={() => navigate(c.id)}
                  className="row"
                >
                  <MessageSquare size={14} />
                  <span className="truncate">{c.title}</span>
                </button>
                <button
                  disabled={busy}
                  aria-label="Delete conversation"
                  className="icon trash"
                  onClick={() => trash(c.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          ) : (
            <p className="muted px-2 text-xs">No conversations yet</p>
          )}
        </div>
      </section>
      <section className="explorer">
        <button className="sectionTitle" aria-expanded={expanded} onClick={() => set(!expanded)}>
          <Files size={14} />
          Repository files{' '}
          {expanded ? (
            <ChevronDown className="ml-auto" size={15} />
          ) : (
            <ChevronRight className="ml-auto" size={15} />
          )}
        </button>
        {expanded && (
          <div className="overflow-auto">
            <Tree files={files} open={showFile} />
          </div>
        )}
      </section>
      <div className="settings">
        <button className="plain" disabled={busy} onClick={() => modal('Repository settings')}>
          <Settings2 size={16} /> Settings
        </button>
        <Theme />
      </div>
    </div>
  )
}
export function Overview({ repo, showFile }: { repo: Repo; showFile: (p: string) => void }) {
  return (
    <div className="overview">
      <a
        className="repoLink"
        href={'https://github.com/' + repo.name}
        target="_blank"
        rel="noreferrer"
      >
        <strong>{repo.name}</strong>
        <ArrowUpRight size={16} />
      </a>
      {repo.description && <p>{repo.description}</p>}
      <div className="numbers">
        <span>
          <Star size={14} />
          {repo.stars.toLocaleString()} stars
        </span>
        <span>
          <GitFork size={14} />
          {repo.forks.toLocaleString()} forks
        </span>
      </div>
      <dl>
        <dt>Default branch</dt>
        <dd>
          <GitBranch size={13} />
          {repo.branch}
        </dd>
        <dt>Indexed files</dt>
        <dd>{repo.files}</dd>
        <dt>Revision</dt>
        <dd>
          <a
            className="link font-mono"
            href={'https://github.com/' + repo.name + '/commit/' + repo.commit}
            target="_blank"
            rel="noreferrer"
          >
            {repo.commit.slice(0, 7)}
            <ExternalLink size={12} />
          </a>
        </dd>
      </dl>
      <h3>Files by language</h3>
      {Object.entries(repo.languages).map(([lang, n]) => (
        <div key={lang} className="lang">
          <span>{languageName(lang)}</span>
          <span className="muted">{n}</span>
        </div>
      ))}
      {repo.readme && (
        <button className="outline mt-5" onClick={() => showFile(repo.readme!)}>
          <FileText size={15} /> View README
        </button>
      )}
    </div>
  )
}
export function Details({
  repo,
  sources,
  hide,
  showFile,
  overview,
  current,
  drawer,
}: {
  repo: Repo
  sources?: Source[]
  hide: () => void
  showFile: (s: string) => void
  overview: () => void
  current: boolean
  drawer: boolean
}) {
  return (
    <div className="details">
      {!drawer && (
        <header className="bar">
          <h2>{sources ? 'Sources (' + sources.length + ')' : 'Repository overview'}</h2>
          <button aria-label="Hide details" className="icon" onClick={hide}>
            <PanelRightClose size={17} />
          </button>
        </header>
      )}
      <div className="overflow-auto">
        {sources ? (
          <div className="sources">
            {sources.length === 0 && (
              <p className="muted mb-4">No supporting excerpts were cited for this response.</p>
            )}
            {sources.map((s, i) => (
              <article key={s.url + i}>
                <div className="sourceTop">
                  <FileCode2 size={15} />
                  {current ? (
                    <button title="View full file" onClick={() => showFile(s.path)}>
                      {s.path}
                    </button>
                  ) : (
                    <span>{s.path}</span>
                  )}
                  <a
                    title="Open source on GitHub"
                    aria-label={'Open ' + s.path + ' on GitHub'}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="icon ml-auto"
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
                <div className="snippet">
                  <div className="codeTop">
                    Lines {s.start}–{s.end}
                    <CopyButton text={s.text} />
                  </div>
                  <Code text={s.text} language={s.language} start={s.start} />
                </div>
              </article>
            ))}
            <button className="outline" onClick={overview}>
              <BookOpen size={15} /> Repository overview
            </button>
          </div>
        ) : (
          <Overview repo={repo} showFile={showFile} />
        )}
      </div>
    </div>
  )
}
