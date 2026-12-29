import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')

test('desktop guides point to one versioned Windows installer on the public release channel', () => {
  const pages = ['README.md', 'docs/english.md', 'docs/index.html']
  const links = pages.flatMap(page => {
    const urls = Array.from(read(page).matchAll(/https:\/\/[^"\s)]+\.exe/g), match => match[0])
    assert.ok(urls.length, page)
    return urls
  })
  assert.equal(new Set(links).size, 1)
  assert.match(links[0], /^https:\/\/github\.com\/steven0089\/vision-desktop-releases\/releases\/download\/v(\d+\.\d+\.\d+)\/VISION-Setup-\1-x64\.exe$/)
})

test('the desktop site, examples and lab replay remain independently reachable', () => {
  for (const file of ['README.md', 'docs/english.md', 'docs/lab.md', 'docs/lab-en.md', 'docs/index.html']) {
    const body = read(file)
    for (const [, href] of body.matchAll(/(?:\]\(|(?:src|srcset|href)=")([^"\s)]+)/g)) {
      if (href.startsWith('https://')) continue
      const target = new URL(href === './' ? 'index.html' : href, new URL(file, root))
      assert.ok(target.href.startsWith(root.href), href)
      assert.ok(statSync(target).isFile(), href)
      if (file.endsWith('.html') && href.startsWith('#')) {
        assert.ok(body.includes('id="' + href.slice(1) + '"'), href)
      }
    }
  }
  const home = read('docs/index.html')
  const links = home.match(/<a\s[^>]+>/g)
  for (const name of ['meeting.md', 'launch-plan.md']) {
    assert.ok(links.some(a => a.includes('download="' + name + '"') && a.includes('href="examples/' + name + '"')), name)
  }
  assert.ok(home.includes('href="replay.html"'))
  assert.notEqual(home, read('docs/replay.html'))
})
