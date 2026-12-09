import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8')

const BASE = 'https://github.com/FilippoTonci/sanctum-desktop/releases/latest/download'
const ASSETS = {
  mac: 'Sanctum-Desktop-arm64.dmg',
  linux: 'Sanctum-Desktop-x86_64.AppImage',
  deb: 'sanctum-desktop-amd64.deb',
}

// Review Focus 4: the hrefs must be complete in the markup, because JS is
// never allowed to build them. If these are absent from the HTML, a visitor
// without working JS has no way to download anything.
//
// Asserts the URL is an href on an actual <a>, not just present somewhere in
// the file. A review found that `html.includes(url)` passed against a page
// whose macOS anchor had no href at all, with the URL surviving only inside an
// HTML comment — a dead button, CI green.
test('every download URL is an href on a real anchor', () => {
  const anchors = html.match(/<a\b[^>]*>/g) ?? []
  for (const asset of Object.values(ASSETS)) {
    const url = `${BASE}/${asset}`
    assert.ok(
      anchors.some((tag) => tag.includes(`href="${url}"`)),
      `no <a> carries href="${url}" — a URL in a comment or in text is not a download`,
    )
  }
})

test('no download href is left for JavaScript to fill in', () => {
  assert.ok(!/href=["'](#|javascript:|)["']/.test(html), 'found a placeholder href')
})

// Review Focus 2: no API reveals a Mac's architecture, so the only protection
// against an Intel user downloading 187 MB that will not run is saying so.
test('the macOS download states it is Apple Silicon only', () => {
  const macLink = html.match(/<a[^>]*data-platform="mac"[\s\S]*?<\/a>/)
  assert.ok(macLink, 'no mac download link found')
  assert.match(macLink[0], /Apple Silicon/i)
})

test('the Windows download is the 64-bit installer', () => {
  const winLink = html.match(/<a[^>]*data-platform="windows"[\s\S]*?<\/a>/)
  assert.ok(winLink, 'no windows download link found')
  assert.match(winLink[0], /Sanctum-Desktop-Setup-x64\.exe/)
  assert.match(winLink[0], /64-bit/)
})

test('the Windows instructions explain getting past SmartScreen', () => {
  assert.match(html, /More info/)
  assert.match(html, /Run anyway/)
})

test('the unsigned warning and the unblock command are both present', () => {
  assert.match(html, /unsigned/i)
  // Not -dr. The recursive form fails on macOS 15+ with "Operation not
  // permitted" on every file inside the bundle: App Management protects the
  // contents of an installed app, and Terminal has no such entitlement.
  // Verified on macOS 26.6.2 — the non-recursive form succeeds, and the
  // top-level flag is the only one Gatekeeper reads.
  assert.match(html, /xattr -d com\.apple\.quarantine/)
  assert.doesNotMatch(html, /xattr -dr/, '-r fails on macOS 15 and later')
})

test('the version line exists and starts hidden', () => {
  const version = html.match(/<[^>]*id="version"[^>]*>/)
  assert.ok(version, 'no #version element')
  assert.match(version[0], /\bhidden\b/, '#version must start hidden')
})

test('declares a language and a viewport', () => {
  assert.match(html, /<html[^>]+lang="en"/)
  assert.match(html, /name="viewport"/)
})

// Decided during the fix pass: no third-party requests. This page's pitch is
// "All on your machine" for a tool whose audience cares about exactly that,
// and Google Fonts transmits every visitor's IP to Google. Self-hosting also
// removes a render-blocking cross-origin dependency.
test('the page makes no third-party requests', () => {
  const external = html.match(/(?:href|src)="(https?:)?\/\/[^"]+"/g) ?? []
  const offsite = external.filter((a) => !a.includes('github.com'))
  assert.deepEqual(
    offsite,
    [],
    'every asset must be first-party; only github.com links (downloads, repos) may be external',
  )
})

// The screenshots are committed images; a typo in a path renders a broken
// image in the middle of the page and nothing else would notice.
test('every image and source the page references exists', () => {
  const refs = [...html.matchAll(/(?:src|srcset)="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((r) => !r.startsWith('http') && !r.endsWith('.js'))
  assert.ok(refs.length >= 6, `expected six screenshots, found ${refs.length}`)
  for (const ref of refs) {
    assert.ok(existsSync(new URL(`../site/${ref}`, import.meta.url)), `${ref} does not exist`)
  }
})

// The hero's one-click download is shown per OS by CSS. Without JS only the
// generic button shows, so it must lead somewhere useful.
test('the hero download works with and without JavaScript', () => {
  const hero = html.match(/<div class="hero-actions">[\s\S]*?<\/div>/)
  assert.ok(hero, 'no hero actions')
  assert.match(hero[0], /data-hero="any"\s+href="#download"/)
  assert.ok(hero[0].includes(`href="${BASE}/${ASSETS.mac}"`), 'hero mac button has no real href')
  assert.ok(hero[0].includes(`href="${BASE}/${ASSETS.linux}"`), 'hero linux button has no real href')
})

// The site is the only feedback channel: the app sends nothing home. Testers
// are lawyers and consultants, so the main route has to be email, not GitHub.
test('feedback is reachable by email without a GitHub account', () => {
  const section = html.match(/<section id="feedback"[\s\S]*?<\/section>/)
  assert.ok(section, 'no #feedback section')
  assert.match(section[0], /<a\b[^>]*href="mailto:[^"@]+@[^"]+"/, 'no mailto link in #feedback')
  assert.match(section[0], /never attach a client document/i)
  assert.match(html, /<nav aria-label="Sections">[\s\S]*?href="#feedback"/)
})

test('the feedback address is not a placeholder', () => {
  assert.doesNotMatch(html, /example\.invalid/, 'replace the placeholder feedback address')
})

// The AI section quotes the Law Society, so it has to say where the quote is
// from; and it sits in the nav so outreach can link straight to #ai.
test('the AI section is in the nav and names its source', () => {
  const section = html.match(/<section id="ai"[\s\S]*?<\/section>/)
  assert.ok(section, 'no #ai section')
  assert.match(html, /<nav aria-label="Sections">[\s\S]*?href="#ai"/)
  assert.match(section[0], /Legal Futures, 12 January 2026/)
  assert.match(section[0], /can still miss a name/)
})
