import { describe, expect, it } from 'vitest'
import { parseCoursesCsv } from './coursesCsv'

describe('parseCoursesCsv', () => {
  it('reads code and name; a name may contain commas or be quoted', () => {
    const { rows, errors } = parseCoursesCsv('Code,Name\r\ncs101, DBMS\n\nMA201,Probability, and Statistics\nCS300,"Compilers, Part 1"')
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { code: 'CS101', name: 'DBMS' }, { code: 'MA201', name: 'Probability, and Statistics' }, { code: 'CS300', name: 'Compilers, Part 1' },
    ])
  })

  it('explains each line it cannot use', () => {
    expect(parseCoursesCsv('CS101,DBMS\nCS102\n,Networks\ncs101,Again').errors).toEqual([
      'Line 2: needs a code and a name', 'Line 3: needs a code and a name', 'Line 4: CS101 is listed twice',
    ])
  })
})
