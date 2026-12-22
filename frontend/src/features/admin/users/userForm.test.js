import { describe, expect, it } from 'vitest'
import { EMPTY_USER, roleFieldErrors, roleFields } from './userForm'

const programs = [{ _id: 'be', name: 'BE CSE', years: 4, batches: ['P', 'Q'] }, { _id: 'me', name: 'ME CSE', years: 2, batches: [] }]

describe('role-dependent user fields', () => {
  it('a student rep needs a program and year, and a batch only where the program has them', () => {
    expect(Object.keys(roleFieldErrors(EMPTY_USER, 'student_rep', programs))).toEqual(['programId'])
    expect(Object.keys(roleFieldErrors({ ...EMPTY_USER, programId: 'be' }, 'student_rep', programs))).toEqual(['year', 'batch'])
    expect(roleFieldErrors({ ...EMPTY_USER, programId: 'me', year: '1' }, 'student_rep', programs)).toEqual({})
    expect(roleFields({ ...EMPTY_USER, programId: 'be', year: '2', batch: 'P' }, 'student_rep', programs)).toEqual({ program: 'BE CSE', year: 2, batch: 'P' })
  })

  it('faculty need a name; the other roles need nothing more', () => {
    expect(Object.keys(roleFieldErrors(EMPTY_USER, 'faculty', programs))).toEqual(['name'])
    expect(roleFields({ ...EMPTY_USER, name: ' Dr. X ' }, 'faculty', programs)).toEqual({ name: 'Dr. X' })
    for (const role of ['admin', 'csea']) {
      expect(roleFieldErrors(EMPTY_USER, role, programs)).toEqual({})
      expect(roleFields(EMPTY_USER, role, programs)).toEqual({})
    }
  })
})
