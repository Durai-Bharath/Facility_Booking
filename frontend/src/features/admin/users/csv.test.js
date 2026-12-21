import { describe, it, expect } from 'vitest'
import { parseUsersCsv } from './csv'

describe('parseUsersCsv', () => {
  it('skips the header and blank lines and reads users', () => {
    const { users, errors } = parseUsersCsv('userId,password,role,email\r\n\nfac9,secret1,faculty,f9@x.in\n')
    expect(errors).toEqual([])
    expect(users).toEqual([{ userId: 'fac9', password: 'secret1', role: 'faculty', email: 'f9@x.in' }])
  })

  it('reports short lines and unknown roles with their line numbers', () => {
    const { users, errors } = parseUsersCsv('a,b,student\nb,pw,teacher,b@x.in\nc,pw,student,c@x.in')
    expect(users.map(u => u.userId)).toEqual(['c'])
    expect(errors).toEqual(['Line 1: needs 4 columns (userId,password,role,email)', 'Line 2: invalid role "teacher"'])
  })
})
