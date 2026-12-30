import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ExternalLink,
  FolderGit2,
  History,
  LoaderCircle,
  X,
} from 'lucide-react'
import github from 'simple-icons/icons/github.svg'
import vercel from 'simple-icons/icons/vercel.svg'
import flask from 'simple-icons/icons/flask.svg'
import express from 'simple-icons/icons/express.svg'
import type { Health, Job, Repo } from './api'
import { Brand, Modal, Theme } from './ui'

const examples = [
  ['vercel/ms', vercel],
  ['pallets/flask', flask],
  ['expressjs/express', express],
]
const project = import.meta.env.VITE_PROJECT_URL
function Graph() {
  return (
    <svg
      className="graph"
      aria-hidden="true"
      viewBox="0 0 660 118"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
    >
      <path d="M0 59H660M20 90H147C179 90 178 59 210 59H230M125 59C158 59 157 28 190 28H292C325 28 324 59 357 59M400 59C434 59 433 90 467 90H640M460 59C493 59 492 28 526 28H636" />
      {[62, 126, 208, 494, 555, 600].map((x) => (
        <circle key={x} cx={x} cy="59" r="4.5" className="node" />
      ))}
      {[
        [99, 90],
        [187, 28],
        [252, 28],
        [462, 90],
        [526, 90],
        [555, 28],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="4.5" className="node" />
      ))}
      <g stroke="var(--accent)" strokeWidth="2">
        <path d="M208 59C241 59 240 90 273 90H305C338 90 337 59 370 59H397C430 59 429 28 462 28H494" />
        <path d="M208 59H400" />
        {[
          [208, 59],
          [273, 90],
          [380, 59],
          [462, 28],
          [494, 28],
        ].map(([x, y]) => (
          <circle className="node" key={x} cx={x} cy={y} r="5" />
        ))}
        <circle cx="307" cy="59" r="11" className="node" />
        <circle cx="307" cy="59" r="5" fill="var(--accent)" />
      </g>
    </svg>
  )
}

export function Progress({ job, cancel }: { job: Job; cancel: () => void }) {
  return (
    <div className="progress" role="status">
      <div className="flex items-center gap-2">
        <LoaderCircle className="animate-spin" size={16} />
        <span>{job.stage}</span>
        <span className="ml-auto tabular-nums">
          {job.total ? job.done + ' / ' + job.total : ''}
        </span>
        <button className="icon" disabled={!job.id} aria-label="Cancel indexing" onClick={cancel}>
          <X size={16} />
        </button>
      </div>
      {job.total > 0 && <progress value={job.done} max={job.total} />}
    </div>
  )
}

export function Home({
  health,
  repos,
  job,
  analyze,
  cancel,
  open,
  error,
}: {
  health?: Health | null
  repos: Repo[]
  job: Job | null
  analyze: (url: string) => void
  cancel: () => void
  open: (repo: Repo) => void
  error: string
}) {
  const [modal, setModal] = useState('')
  const [url, setUrl] = useState('')
  const [invalid, setInvalid] = useState('')
  const close = () => setModal('')
  function submit(input: string) {
    const value = input.trim().replace(/^(www\.)?github\.com\//i, 'https://github.com/')
    if (!/^https:\/\/(www\.)?github\.com\/[\w-]+\/[\w.-]+\/?$/i.test(value))
      return setInvalid(
        'Enter a full GitHub repository URL, for example https://github.com/vercel/ms.',
      )
    setInvalid('')
    setUrl(value)
    analyze(value)
  }
  return (
    <div className="home">
      <header className="homeNav">
        <Brand />
        <nav className="flex items-center gap-2">
          {project && /^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?$/.test(project) && (
            <a
              href={project}
              className="icon"
              aria-label="View GitChat on GitHub"
              target="_blank"
              rel="noreferrer"
            >
              <img className="monoIcon" src={github} width={18} alt="" />
            </a>
          )}
          <button disabled={!!job} className="plain" onClick={() => setModal('history')}>
            <History size={16} />
            <span>
              Recent<span className="max-sm:hidden"> repositories</span>
            </span>
            <ChevronDown size={14} />
          </button>
          <span className="sep" />
          <Theme />
        </nav>
      </header>
      <main className="start">
        <div className="launch">
          <div className="diagram">
            <Graph />
          </div>
          <h1>
            Understand any codebase<span>.</span>
          </h1>
          <p>
            Ask questions about a public GitHub repository and get answers with source references.
          </p>
          <form
            className="repoForm"
            onSubmit={(e) => {
              e.preventDefault()
              submit(url)
            }}
          >
            <label className="flex items-center flex-1 min-w-0 gap-3">
              <img alt="" className="monoIcon" width={22} height={22} src={github} />
              <input
                aria-label="GitHub repository URL"
                placeholder="https://github.com/owner/repository"
                autoComplete="off"
                spellCheck={false}
                value={url}
                disabled={!!job}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setInvalid('')
                }}
              />
            </label>
            <button className="primary" disabled={!!job}>
              {job ? 'Analyzing…' : 'Analyze repository'}
              {job ? <LoaderCircle size={17} className="animate-spin" /> : <ArrowRight size={17} />}
            </button>
          </form>
          {(invalid || error) && (
            <p role="alert" className="error mt-4">
              {invalid || error}
            </p>
          )}
          {job ? (
            <Progress job={job} cancel={cancel} />
          ) : (
            <div className="examples">
              <span>Try an example</span>
              {examples.map(([name, logo]) => (
                <button key={name} onClick={() => submit('https://github.com/' + name)}>
                  <img alt="" width={15} height={15} className="monoIcon" src={logo} />
                  {name}
                </button>
              ))}
            </div>
          )}
        </div>
      </main>
      <footer className="homeFooter">
        <span>
          <i className={health ? 'online' : ''} />
          {health === undefined
            ? 'Connecting…'
            : health === null
              ? 'Backend offline'
              : health.mode === 'gemini'
                ? 'API connected'
                : 'Local search mode'}
        </span>
        <button className="plain" onClick={() => setModal('help')}>
          <BookOpen size={15} /> How it works
        </button>
      </footer>
      {modal === 'history' && (
        <Modal title="Recent repositories" close={close}>
          <div className="modalContent">
            {repos.length ? (
              repos.map((r) => (
                <button className="row" key={r.id} onClick={() => open(r)}>
                  <FolderGit2 size={16} />
                  <span className="truncate">{r.name}</span>
                  <span className="ml-auto muted">{r.files} files</span>
                </button>
              ))
            ) : (
              <p>Analyzed repositories will appear here on this device.</p>
            )}
          </div>
        </Modal>
      )}
      {modal === 'help' && (
        <Modal title="How GitChat works" close={close}>
          <div className="modalContent help">
            <h3>1. Analyze a repository</h3>
            <p>
              Paste a public GitHub URL. GitChat downloads readable files from the default branch
              and builds a local search index. It never runs repository code.
            </p>
            <h3>2. Ask about the code</h3>
            <p>
              GitChat finds matching excerpts on this computer. When configured, Gemini receives
              your question, selected code and recent conversation context to generate an answer.
            </p>
            <h3>3. Check the sources</h3>
            <p>
              Open a reference to inspect the exact code and line range. Files and chats stay in
              local storage until you delete them in repository settings.
            </p>
            <a className="link" href="/docs" target="_blank" rel="noreferrer">
              API documentation <ExternalLink size={14} />
            </a>
          </div>
        </Modal>
      )}
    </div>
  )
}
