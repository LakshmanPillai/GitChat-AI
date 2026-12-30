export interface Repo {
  id: string
  name: string
  description: string
  branch: string
  stars: number
  forks: number
  commit: string
  files: number
  chunks: number
  languages: Record<string, number>
  readme: string | null
  indexed_at: string
  model: string
}
export interface Health {
  status: string
  mode: 'gemini' | 'search'
  model: string
}
export interface Job {
  id: string
  repo_id: string
  stage: string
  state: 'indexing' | 'error' | 'cancelled' | 'ready'
  done: number
  total: number
  error: string | null
}
export interface FileInfo {
  path: string
  language: string
}
export interface SourceFile extends FileInfo {
  content: string
  url: string
}
export interface Source extends FileInfo {
  start: number
  end: number
  text: string
  url: string
}
export interface Turn {
  question: string
  answer: string
  mode: string
  sources: Source[]
  commit: string
}
export interface Conversation {
  id: string
  title: string
  updated: string
}
export interface Chat extends Conversation {
  turns: Turn[]
}

export async function api<T>(
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch('/api' + path, {
    method,
    signal,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  })
  if (res.status === 204) return undefined as T
  const result = await res.json().catch(() => null)
  if (!res.ok || !result)
    throw new Error(result?.detail || 'Cannot reach GitChat. Check that the backend is running.')
  return result
}

export function exportChat(repo: Repo, chat: Chat) {
  const lines = [
    '# ' + repo.name,
    ...chat.turns.flatMap((t) => [
      '## ' + t.question,
      t.answer,
      ...t.sources.map((s) => '- [' + s.path + ' L' + s.start + '–' + s.end + '](' + s.url + ')'),
    ]),
  ]
  const url = URL.createObjectURL(new Blob([lines.join('\n\n')], { type: 'text/markdown' }))
  const a = document.createElement('a')
  a.href = url
  a.download = repo.name.replace('/', '-') + '-' + chat.id.slice(0, 6) + '.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const languageName = (s: string) =>
  (
    ({
      javascript: 'JavaScript',
      typescript: 'TypeScript',
      csharp: 'C#',
      cpp: 'C++',
      html: 'HTML',
      css: 'CSS',
      json: 'JSON',
      sql: 'SQL',
      yaml: 'YAML',
      toml: 'TOML',
    }) as Record<string, string>
  )[s] ?? s.charAt(0).toUpperCase() + s.slice(1)
