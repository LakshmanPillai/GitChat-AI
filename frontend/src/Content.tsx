import { isValidElement, memo, useEffect, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import Syntax from 'react-syntax-highlighter/dist/esm/light'
import js from 'react-syntax-highlighter/dist/esm/languages/hljs/javascript'
import ts from 'react-syntax-highlighter/dist/esm/languages/hljs/typescript'
import python from 'react-syntax-highlighter/dist/esm/languages/hljs/python'
import java from 'react-syntax-highlighter/dist/esm/languages/hljs/java'
import markdown from 'react-syntax-highlighter/dist/esm/languages/hljs/markdown'
import json from 'react-syntax-highlighter/dist/esm/languages/hljs/json'
import bash from 'react-syntax-highlighter/dist/esm/languages/hljs/bash'
import css from 'react-syntax-highlighter/dist/esm/languages/hljs/css'
import xml from 'react-syntax-highlighter/dist/esm/languages/hljs/xml'
import yaml from 'react-syntax-highlighter/dist/esm/languages/hljs/yaml'
import sql from 'react-syntax-highlighter/dist/esm/languages/hljs/sql'
import go from 'react-syntax-highlighter/dist/esm/languages/hljs/go'
import rust from 'react-syntax-highlighter/dist/esm/languages/hljs/rust'
import cpp from 'react-syntax-highlighter/dist/esm/languages/hljs/cpp'
import ruby from 'react-syntax-highlighter/dist/esm/languages/hljs/ruby'
import php from 'react-syntax-highlighter/dist/esm/languages/hljs/php'
import c from 'react-syntax-highlighter/dist/esm/languages/hljs/c'
import csharp from 'react-syntax-highlighter/dist/esm/languages/hljs/csharp'
import kotlin from 'react-syntax-highlighter/dist/esm/languages/hljs/kotlin'
import swift from 'react-syntax-highlighter/dist/esm/languages/hljs/swift'
import scala from 'react-syntax-highlighter/dist/esm/languages/hljs/scala'
import dart from 'react-syntax-highlighter/dist/esm/languages/hljs/dart'
import lua from 'react-syntax-highlighter/dist/esm/languages/hljs/lua'
import r from 'react-syntax-highlighter/dist/esm/languages/hljs/r'
import elixir from 'react-syntax-highlighter/dist/esm/languages/hljs/elixir'
import haskell from 'react-syntax-highlighter/dist/esm/languages/hljs/haskell'
import scss from 'react-syntax-highlighter/dist/esm/languages/hljs/scss'
import ini from 'react-syntax-highlighter/dist/esm/languages/hljs/ini'
import powershell from 'react-syntax-highlighter/dist/esm/languages/hljs/powershell'
import protobuf from 'react-syntax-highlighter/dist/esm/languages/hljs/protobuf'
import clojure from 'react-syntax-highlighter/dist/esm/languages/hljs/clojure'
import julia from 'react-syntax-highlighter/dist/esm/languages/hljs/julia'
import dockerfile from 'react-syntax-highlighter/dist/esm/languages/hljs/dockerfile'
import makefile from 'react-syntax-highlighter/dist/esm/languages/hljs/makefile'
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
} from 'lucide-react'
import { api, type FileInfo, type SourceFile } from './api'
import { CopyButton, Modal } from './ui'

const grammars = {
  javascript: js,
  typescript: ts,
  python,
  java,
  markdown,
  json,
  bash,
  css,
  xml,
  yaml,
  sql,
  go,
  rust,
  cpp,
  ruby,
  php,
  c,
  csharp,
  kotlin,
  swift,
  scala,
  dart,
  lua,
  r,
  elixir,
  haskell,
  scss,
  ini,
  powershell,
  protobuf,
  clojure,
  julia,
  dockerfile,
  makefile,
}
for (const [name, lang] of Object.entries(grammars)) {
  Syntax.registerLanguage(name, lang)
}
const aliases = new Map(
  Object.entries({
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    py: 'python',
    rs: 'rust',
    sh: 'bash',
    shell: 'bash',
    yml: 'yaml',
    md: 'markdown',
    html: 'xml',
    toml: 'ini',
    vue: 'xml',
    svelte: 'xml',
    'c++': 'cpp',
    'c#': 'csharp',
    cs: 'csharp',
    rb: 'ruby',
  }),
)
export const Code = memo(function Code({
  text,
  language,
  start,
}: {
  text: string
  language: string
  start?: number
}) {
  const label = language.toLowerCase()
  const grammar = aliases.get(label) ?? label
  return (
    <Syntax
      className="syntax"
      language={Object.hasOwn(grammars, grammar) ? grammar : 'text'}
      showLineNumbers={!!start}
      startingLineNumber={start}
      useInlineStyles={false}
      lineNumberStyle={{
        minWidth: '3.5em',
        textAlign: 'right',
        paddingRight: '1.1em',
        color: 'var(--muted)',
        userSelect: 'none',
      }}
    >
      {text}
    </Syntax>
  )
})
function Block({ children }: { children?: ReactNode }) {
  if (!isValidElement<{ className?: string; children?: string }>(children))
    return <pre>{children}</pre>
  const language = children.props.className?.replace('language-', '') || 'text'
  const text = String(children.props.children).replace(/\n$/, '')
  return (
    <div className="blockCode">
      <div className="codeTop">
        {language}
        <CopyButton text={text} />
      </div>
      <Code text={text} language={language} />
    </div>
  )
}
export const RichText = memo(function RichText({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          img: () => null,
          a: ({ children }) => <span>{children}</span>,
          pre: Block,
        }}
      >
        {text}
      </Markdown>
    </div>
  )
})

export function FileModal({
  base,
  path,
  close,
}: {
  base: string
  path: string
  close: () => void
}) {
  const [file, setFile] = useState<SourceFile>()
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(/^readme/i.test(path))
  useEffect(() => {
    const controller = new AbortController()
    api<SourceFile>(
      base + '/file?path=' + encodeURIComponent(path),
      'GET',
      undefined,
      controller.signal,
    )
      .then(setFile)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [path, base])
  return (
    <Modal kind="viewer" title={path} close={close}>
      {file ? (
        <>
          <div className="codeTop">
            {file.language === 'markdown' || /^readme/i.test(path) ? (
              <button className="plain" onClick={() => setPreview(!preview)}>
                {preview ? 'View code' : 'Preview'}
              </button>
            ) : (
              <span>{file.language}</span>
            )}
            <div className="flex items-center gap-2">
              <CopyButton text={file.content} label="Copy file" />
              <a className="link" href={file.url} target="_blank" rel="noreferrer">
                GitHub <ExternalLink size={14} />
              </a>
            </div>
          </div>
          <div className="overflow-auto">
            {preview ? (
              <RichText text={file.content} />
            ) : (
              <Code text={file.content} language={file.language} start={1} />
            )}
          </div>
        </>
      ) : (
        <p className="p-6">{error || 'Opening file…'}</p>
      )}
    </Modal>
  )
}

export function Tree({
  files,
  open,
  prefix = '',
}: {
  files: FileInfo[]
  open: (path: string) => void
  prefix?: string
}) {
  const folders = new Map<string, FileInfo[]>()
  const leaves: FileInfo[] = []
  for (const file of files) {
    const parts = file.path.slice(prefix.length).split('/')
    if (parts.length === 1) leaves.push(file)
    else {
      const folder = parts[0]
      if (!folders.has(folder)) folders.set(folder, [])
      folders.get(folder)!.push(file)
    }
  }
  return (
    <div className="tree">
      {Array.from(folders, ([name, children]) => (
        <Directory key={name} name={name}>
          <Tree files={children} open={open} prefix={prefix + name + '/'} />
        </Directory>
      ))}
      {leaves.map((f) => (
        <button key={f.path} className="row" title={f.path} onClick={() => open(f.path)}>
          <FileCode2 size={14} />
          <span className="truncate">{f.path.slice(prefix.length)}</span>
        </button>
      ))}
    </div>
  )
}
function Directory({ name, children }: { name: string; children: ReactNode }) {
  const [expanded, set] = useState(false)
  return (
    <>
      <button className="row" onClick={() => set(!expanded)} aria-expanded={expanded}>
        {expanded ? (
          <>
            <ChevronDown size={13} />
            <FolderOpen size={14} />
          </>
        ) : (
          <>
            <ChevronRight size={13} />
            <Folder size={14} />
          </>
        )}
        <span className="truncate">{name}</span>
      </button>
      {expanded && children}
    </>
  )
}
