import { describe, expect, it } from 'vitest'
import { parseUsersCsv } from './csv'

describe('parseUsersCsv', () => {
  it('reads the name of every user and the class of a student rep, skipping the header and blank lines', () => {
    const { rows, errors } = parseUsersCsv([
      'userId,password,role,email,name,program,year,batch',
      'fac9,p,faculty,f@x.in,Dr. Doe',
      '',
      'rep9,p,student_rep,r@x.in,Asha,BE CSE,2,P',
      'cs9,p,csea,c@x.in,Ravi',
    ].join('\n'))
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { userId: 'fac9', password: 'p', role: 'faculty', email: 'f@x.in', name: 'Dr. Doe' },
      { userId: 'rep9', password: 'p', role: 'student_rep', email: 'r@x.in', name: 'Asha', program: 'BE CSE', year: '2', batch: 'P' },
      { userId: 'cs9', password: 'p', role: 'csea', email: 'c@x.in', name: 'Ravi' },
    ])
  })

  it('explains each line it cannot use', () => {
    const { rows, errors } = parseUsersCsv('a,p,faculty\nb,p,student,b@x.in\nc,p,faculty,c@x.in\nd,p,student_rep,d@x.in,D')
    expect(rows).toEqual([])
    expect(errors).toEqual([
      'Line 1: needs at least userId, password, role, email and name',
      'Line 2: invalid role "student"',
      'Line 3: needs a name',
      'Line 4: a student rep needs a program and a year',
    ])
  })
})
