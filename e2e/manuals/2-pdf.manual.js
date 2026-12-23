/**
 * Renders manuals/src/<role>.md to manuals/<role>_manual.pdf with Chrome's PDF printer.
 * The Markdown subset: # headings, paragraphs, - and 1. lists, | tables |, ![caption](images/x.jpg),
 * **bold**, `code`, and "@include _part.md" lines for sections shared between manuals.
 */
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')
const { test } = require('@playwright/test')

const ROOT = path.resolve(__dirname, '../../manuals')
const SRC = path.join(ROOT, 'src')
const OUT_HTML = path.resolve(__dirname, '../.manuals-html')
const MANUALS = ['admin', 'faculty', 'csea', 'student_rep']
const LOGO = path.resolve(__dirname, '../../frontend/src/assets/logo.png')

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inline = s => escapeHtml(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')

function expand(file, seen = new Set()) {
  if (seen.has(file)) throw new Error(`Include loop at ${file}`)
  return fs.readFileSync(path.join(SRC, file), 'utf8').split('\n')
    .flatMap(line => {
      const m = line.match(/^@include (\S+)$/)
      return m ? expand(m[1], new Set([...seen, file])).concat('') : [line]
    })
}

function toHtml(lines) {
  const html = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    let m
    if ((m = line.match(/^(#{1,3}) (.*)$/))) {
      html.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); i++
    } else if ((m = line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/))) {
      const src = pathToFileURL(path.join(ROOT, m[2])).href
      html.push(`<figure><img src="${src}" alt="${escapeHtml(m[1])}"><figcaption>${inline(m[1])}</figcaption></figure>`); i++
    } else if (line.startsWith('|')) {
      const rows = []
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++])
      const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim())
      const [head, , ...body] = rows
      html.push(`<table><thead><tr>${cells(head).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${
        body.map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
    } else if (/^(- |\d+\. )/.test(line)) {
      const ordered = /^\d+\. /.test(line)
      const items = []
      while (i < lines.length && (ordered ? /^\d+\. /.test(lines[i]) : /^- /.test(lines[i]))) {
        items.push(lines[i].replace(/^(- |\d+\. )/, '')); i++
      }
      const tag = ordered ? 'ol' : 'ul'
      html.push(`<${tag}>${items.map(t => `<li>${inline(t)}</li>`).join('')}</${tag}>`)
    } else {
      const para = []
      while (i < lines.length && lines[i].trim() && !/^(#|!\[|\||- |\d+\. )/.test(lines[i])) para.push(lines[i++])
      html.push(`<p>${inline(para.join(' '))}</p>`)
    }
  }
  return html.join('\n')
}

const CSS = `
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  body { font-family: "Noto Sans", "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.5; }
  .cover { display: flex; align-items: center; gap: 14px; border-bottom: 3px solid #7a5c1c; padding-bottom: 12px; margin-bottom: 18px; }
  .cover img { width: 52px; height: 52px; }
  .cover .product { font-size: 10pt; color: #475569; }
  h1 { font-size: 22pt; margin: 0; color: #0f172a; }
  h2 { font-size: 14pt; color: #5a4010; margin: 22px 0 8px; padding-top: 4px; border-top: 1px solid #e2e8f0; break-after: avoid; }
  h3 { font-size: 11.5pt; margin: 14px 0 6px; break-after: avoid; }
  p, li { orphans: 3; widows: 3; }
  ul, ol { padding-left: 20px; }
  li { margin: 3px 0; }
  code { font-family: "Noto Sans Mono", Consolas, monospace; background: #f1f5f9; padding: 0 3px; border-radius: 3px; font-size: 9.5pt; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; font-size: 9.5pt; break-inside: avoid; }
  th { text-align: left; background: #f2e8d3; color: #3d2b0a; }
  th, td { border: 1px solid #e2e8f0; padding: 5px 7px; vertical-align: top; }
  figure { margin: 10px 0 16px; break-inside: avoid; }
  figure img { width: 100%; border: 1px solid #cbd5e1; border-radius: 6px; }
  figure img[src*="phone-"], figure img[src*="-menu"] { width: 42%; }
  figcaption { font-size: 9pt; color: #475569; margin-top: 4px; }
  a { color: #5a4010; }
`

test('render the manuals to PDF', async ({ page }) => {
  fs.mkdirSync(OUT_HTML, { recursive: true })
  for (const name of MANUALS) {
    const lines = expand(`${name}.md`)
    const [title, ...rest] = lines
    const heading = title.replace(/^# /, '')
    const body = toHtml(rest)
    const doc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(heading)}</title><style>${CSS}</style></head><body>
      <div class="cover"><img src="${pathToFileURL(LOGO).href}" alt=""><div><div class="product">Facility Booking Management System</div><h1>${inline(heading)}</h1></div></div>
      ${body}</body></html>`
    const file = path.join(OUT_HTML, `${name}.html`)
    fs.writeFileSync(file, doc)
    await page.goto(pathToFileURL(file).href)
    await page.waitForLoadState('load')
    await page.pdf({
      path: path.join(ROOT, `${name}_manual.pdf`),
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;font-size:8px;color:#64748b;padding:0 16mm;display:flex;justify-content:space-between;font-family:Arial,sans-serif"><span>${escapeHtml(heading)} · Facility Booking</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
      margin: { top: '16mm', bottom: '18mm', left: '16mm', right: '16mm' },
    })
  }
})
