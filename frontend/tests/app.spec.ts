import { test, expect, type Page } from '@playwright/test'
import type { Chat } from '../src/api'

const commit = '1'.repeat(40)
const repo = {
  id: 'r',
  name: 'vercel/ms',
  description: 'Test snapshot',
  branch: 'main',
  files: 2,
  stars: 2,
  forks: 1,
  languages: { typescript: 1, markdown: 1 },
  chunks: 2,
  commit,
  readme: 'README.md',
  indexed_at: '2026-05-01',
}
const source = {
  path: 'src/clock.ts',
  language: 'typescript',
  text: 'export const seconds = 1;',
  start: 1,
  end: 1,
  url: 'https://github.com/vercel/ms/blob/' + commit + '/src/clock.ts#L1-L1',
}
const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function mock(page: Page) {
  let chat: Chat | undefined
  let indexed = false
  const job = {
    id: 'work',
    repo_id: 'r',
    stage: 'Downloading files',
    total: 2,
    done: 1,
    state: 'indexing',
  }
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const method = request.method()
    const url = new URL(request.url())
    const path = url.pathname.substring(4)
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status })
    if (path === '/health') return reply({ status: 'ok', mode: 'gemini' })
    if (path === '/repos' && method === 'GET') return reply(indexed ? [repo] : [])
    if (path === '/repos' && method === 'POST') {
      if (request.postDataJSON().url !== 'https://github.com/vercel/ms')
        return reply({ detail: 'Repository not found.' }, 404)
      return reply(job, 202)
    }
    if (path === '/jobs/work') {
      if (method === 'DELETE') return reply({ ...job, state: 'cancelled' })
      indexed = true
      return reply({ ...job, state: 'ready' })
    }
    if (path === '/repos/r/tree')
      return reply([source, { path: 'README.md', language: 'markdown' }])
    if (path === '/repos/r/file')
      return reply(
        url.searchParams.get('path') === 'README.md'
          ? {
              path: 'README.md',
              language: 'markdown',
              content:
                '# Welcome\n![bad](https://tracker.invalid/image)\n<script>throw Error()</script>',
              url: source.url,
            }
          : { ...source, content: source.text },
      )
    if (path === '/repos/r/chat') {
      const { question, regenerate } = request.postDataJSON()
      await tick(350)
      const turn = {
        question,
        answer: '**Seconds** are configured here.\n\n~~~ts\nexport const seconds = 1;\n~~~',
        sources: [source],
        commit,
        mode: 'gemini',
      }
      chat = {
        id: 'chat',
        title: question,
        updated: 'now',
        turns: regenerate ? [turn] : [...(chat?.turns ?? []), turn],
      }
      return reply(chat)
    }
    if (method === 'DELETE') {
      chat = undefined
      return route.fulfill({ status: 204 })
    }
    if (path === '/repos/r/chats') return reply(chat ? [chat] : [])
    if (path === '/repos/r/chats/chat') return reply(chat)
    return reply({ detail: 'Unexpected path' }, 404)
  })
  await page.goto('/')
  await expect(page.getByText('API connected')).toBeVisible()
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function analyze(page: Page) {
  await button(page, 'vercel/ms').click()
  await expect(page.getByText('Downloading files')).toBeVisible()
  await expect(page.getByText('Ask about ms')).toBeVisible()
}
test.beforeEach(async ({ page }) => mock(page))

test('input validation, server errors, cancellation and theme persistence', async ({ page }) => {
  const field = page.getByLabel('GitHub repository URL')
  await field.fill('file:///etc')
  await field.press('Enter')
  await expect(page.getByRole('alert')).toContainText('GitHub repository URL')
  await field.fill('github.com/owner/wrong')
  await button(page, 'Analyze repository').click()
  await expect(page.getByRole('alert')).toContainText('Repository not found')
  await button(page, 'vercel/ms').click()
  await button(page, 'Cancel indexing').click()
  await expect(button(page, 'Analyze repository')).toBeEnabled()
  await button(page, 'Switch to dark theme').click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await button(page, 'How it works').click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
test('explorer, highlighting, README safety and keyboard navigation', async ({ page }) => {
  await analyze(page)
  await button(page, 'src').focus()
  await page.keyboard.press('Enter')
  await button(page, 'clock.ts').click()
  await expect(page.locator('dialog .hljs-keyword').first()).toBeVisible()
  await expect(page.locator('dialog .react-syntax-highlighter-line-number')).toHaveText('1')
  await expect(page.locator('dialog a')).toHaveAttribute('href', source.url)
  await page.keyboard.press('Escape')
  await button(page, 'View README').click()
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible()
  await expect(page.locator('dialog script,dialog img')).toHaveCount(0)
  await button(page, 'View code').click()
  await expect(page.locator('dialog .syntax')).toContainText('tracker.invalid')
})
test('chat, citations, regeneration, export and deletion', async ({ page }) => {
  await analyze(page)
  const input = page.getByRole('textbox')
  await input.fill('Show the seconds constant')
  await input.press('Shift+Enter')
  await expect(input).toHaveValue('Show the seconds constant\n')
  await input.press('Enter')
  await expect(button(page, 'Stop generating')).toBeVisible()
  await expect(page.locator('.turn strong')).toHaveText('Seconds')
  await expect(page.locator('.turn .hljs-keyword').first()).toBeVisible()
  await expect(page.getByText('Lines 1–1')).toBeVisible()
  await expect(page.locator('.sourceTop a')).toHaveAttribute('href', source.url)
  await button(page, 'Hide details').click()
  await button(page, '1 source').click()
  await expect(page.locator('.sourceTop')).toBeVisible()
  await button(page, 'Regenerate').click()
  await expect(button(page, 'Stop generating')).toBeVisible()
  await expect(button(page, 'Regenerate')).toBeEnabled()
  await expect(page.locator('.turn')).toHaveCount(1)
  const download = page.waitForEvent('download')
  await button(page, 'Export Markdown').click()
  expect((await download).suggestedFilename()).toMatch(/\.md$/)
  await button(page, 'New conversation').click()
  await button(page, 'Show the seconds constant').click()
  await expect(page.locator('.turn')).toHaveCount(1)
  await button(page, 'Delete conversation').click()
  await button(page, 'Delete').click()
  await expect(page.getByText('No conversations yet')).toBeVisible()
})
test('phone drawers and responsive content', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await analyze(page)
  await button(page, 'Open navigation').click()
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible()
  await page.keyboard.press('Escape')
  await button(page, 'What does this repository do?').click()
  await button(page, '1 source').click()
  await expect(page.getByRole('dialog', { name: 'Sources' })).toBeVisible()
  await page.keyboard.press('Escape')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
