import { describe, expect, it } from 'vitest'
import { EMPTY_USER, roleFieldErrors, roleFields } from './userForm'

const named = { ...EMPTY_USER, name: ' Dr. X ' }
const programs = [{ _id: 'be', name: 'BE CSE', years: 4, batches: ['P', 'Q'] }, { _id: 'me', name: 'ME CSE', years: 2, batches: [] }]

describe('role-dependent user fields', () => {
  it('a student rep needs a program and year, and a batch only where the program has them', () => {
    expect(Object.keys(roleFieldErrors(named, 'student_rep', programs))).toEqual(['programId'])
    expect(Object.keys(roleFieldErrors({ ...named, programId: 'be' }, 'student_rep', programs))).toEqual(['year', 'batch'])
    expect(roleFieldErrors({ ...named, programId: 'me', year: '1' }, 'student_rep', programs)).toEqual({})
    expect(roleFields({ ...named, programId: 'be', year: '2', batch: 'P' }, 'student_rep', programs)).toEqual({ name: 'Dr. X', program: 'BE CSE', year: 2, batch: 'P' })
  })

  it('everyone needs a name; only student reps need more', () => {
    for (const role of ['admin', 'csea', 'faculty']) {
      expect(Object.keys(roleFieldErrors(EMPTY_USER, role, programs))).toEqual(['name'])
      expect(roleFieldErrors(named, role, programs)).toEqual({})
      expect(roleFields(named, role, programs)).toEqual({ name: 'Dr. X' })
    }
  })
})
