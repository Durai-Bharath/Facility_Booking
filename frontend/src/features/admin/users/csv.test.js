import { describe, expect, it } from 'vitest'
import { parseUsersCsv } from './csv'

describe('parseUsersCsv', () => {
  it('reads each role with the columns it needs, skipping the header and blank lines', () => {
    const { users, errors } = parseUsersCsv([
      'userId,password,role,email,name,program,year,batch',
      'fac9,p,faculty,f@x.in,Dr. Doe',
      '',
      'rep9,p,student_rep,r@x.in,,BE CSE,2,P',
      'cs9,p,csea,c@x.in',
    ].join('\n'))
    expect(errors).toEqual([])
    expect(users).toEqual([
      { userId: 'fac9', password: 'p', role: 'faculty', email: 'f@x.in', name: 'Dr. Doe' },
      { userId: 'rep9', password: 'p', role: 'student_rep', email: 'r@x.in', program: 'BE CSE', year: '2', batch: 'P' },
      { userId: 'cs9', password: 'p', role: 'csea', email: 'c@x.in' },
    ])
  })

  it('explains each line it cannot use', () => {
    const { users, errors } = parseUsersCsv('a,p,faculty\nb,p,student,b@x.in\nc,p,faculty,c@x.in\nd,p,student_rep,d@x.in')
    expect(users).toEqual([])
    expect(errors).toEqual([
      'Line 1: needs at least userId, password, role and email',
      'Line 2: invalid role "student"',
      'Line 3: a faculty member needs a name',
      'Line 4: a student rep needs a program and a year',
    ])
  })
})
