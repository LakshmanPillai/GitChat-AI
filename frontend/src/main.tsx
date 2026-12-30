import { StrictMode, useEffect, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import './styles.css'
import { api, type Health, type Job, type Repo } from './api'
import { Home } from './Home'
const Workspace = lazy(() => import('./Workspace'))

document.documentElement.dataset.theme = localStorage.getItem('theme') === 'dark' ? 'dark' : 'light'
export function App() {
  const [repos, setRepos] = useState<Repo[]>([])
  const [repo, select] = useState<Repo | null>(null)
  const [health, setHealth] = useState<Health | null>()
  const [job, setJob] = useState<Job | null>(null)
  const [error, setError] = useState('')
  function open(next: Repo | null) {
    select(next)
    setError('')
  }
  useEffect(() => {
    function check() {
      api<Health>('/health')
        .then(setHealth)
        .catch(() => setHealth(null))
      api<Repo[]>('/repos')
        .then(setRepos)
        .catch(() => {})
    }
    check()
    const timer = setInterval(check, 30000)
    return () => clearInterval(timer)
  }, [])
  async function start(url?: string) {
    setError('')
    try {
      setJob({
        id: '',
        repo_id: '',
        stage: 'Connecting to GitHub',
        done: 0,
        total: 0,
        state: 'indexing',
        error: null,
      })
      const result = await api<Job>(
        url ? '/repos' : '/repos/' + repo?.id + '/refresh',
        'POST',
        url ? { url } : undefined,
      )
      setJob(result)
    } catch (e) {
      setJob(null)
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    if (!job?.id) return
    let live = true
    async function poll(j: Job) {
      try {
        const next = j.state === 'indexing' ? await api<Job>('/jobs/' + j.id) : j
        if (!live) return
        if (next.state === 'indexing') return setJob(next)
        if (next.state === 'error') throw new Error(next.error || 'Indexing failed.')
        if (next.state === 'ready') {
          const all = await api<Repo[]>('/repos')
          if (!live) return
          const saved = all.find((x) => x.id === next.repo_id)
          if (!saved) throw new Error('Repository was removed.')
          setRepos(all)
          select(saved)
        }
        setJob(null)
      } catch (e) {
        if (live) {
          setJob(null)
          setError((e as Error).message)
        }
      }
    }
    const handle = setTimeout(() => poll(job), job.state === 'indexing' ? 500 : 0)
    return () => {
      live = false
      clearTimeout(handle)
    }
  }, [job])
  async function cancel() {
    if (!job?.id) return
    try {
      setJob(await api<Job>('/jobs/' + job.id, 'DELETE'))
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const common = { health, job, repos, open, cancel, error }
  return repo ? (
    <Suspense
      fallback={<div className="grid min-h-dvh place-items-center">Opening workspace…</div>}
    >
      <Workspace
        key={repo.id + '-' + repo.indexed_at}
        {...common}
        repo={repo}
        refresh={() => start()}
        remove={() => {
          setRepos(repos.filter((r) => r.id !== repo.id))
          open(null)
        }}
      />
    </Suspense>
  ) : (
    <Home {...common} analyze={start} />
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
