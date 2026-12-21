import { describe, it, expect } from 'vitest'
import { pdfFileError, MAX_PDF_BYTES } from './pdfFile'

describe('pdfFileError', () => {
  const file = (name, type, size) => ({ name, type, size })
  it('requires a file', () => expect(pdfFileError(null)).toMatch(/attach/))
  it('accepts a small PDF', () => expect(pdfFileError(file('a.pdf', 'application/pdf', 1000))).toBe(''))
  it('rejects other types', () => expect(pdfFileError(file('a.png', 'image/png', 10))).toMatch(/Only PDF/))
  it('rejects files over the server limit', () => expect(pdfFileError(file('a.pdf', 'application/pdf', MAX_PDF_BYTES + 1))).toMatch(/2 MB/))
})
