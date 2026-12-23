/**
 * Programs and classes. A class is a program + year + batch, e.g. "BE CSE · Year 2 · Batch P".
 * It has no document of its own: classKey identifies it on users, timetable entries and bookings.
 */
const Program = require('../models/Program');
const Reservation = require('../models/Reservation');
const User = require('../models/User');
const TimetableEntry = require('../models/TimetableEntry');
const AppError = require('../lib/AppError');
const { todayStr } = require('../lib/campusTime');

const classKeyOf = (programId, year, batch) => `${programId}|${year}|${batch || ''}`;

function parseClassKey(key) {
  const [programId, year, batch = ''] = String(key).split('|');
  return { programId, year: Number(year), batch };
}

function labelOf(programName, year, batch) {
  return [programName, `Year ${year}`, batch && `Batch ${batch}`].filter(Boolean).join(' · ');
}

/** Checks a year and batch against a program and returns the class they name. */
function classOf(program, year, batch = '') {
  if (year > program.years) throw AppError.badRequest(`${program.name} has only ${program.years} years`);
  if (program.batches.length && !program.batches.includes(batch)) {
    throw AppError.badRequest(`Choose a batch of ${program.name}: ${program.batches.join(', ')}`);
  }
  if (!program.batches.length && batch) throw AppError.badRequest(`${program.name} has no batches`);
  return {
    programId: program._id,
    year,
    batch,
    classKey: classKeyOf(program._id, year, batch),
    label: labelOf(program.name, year, batch),
  };
}

/** The class named by a program name, year and batch, or a 400. Used when registering student reps. */
async function resolveClass({ program: name, year, batch }) {
  const program = await Program.findOne({ name }).lean();
  if (!program) throw AppError.badRequest(`There is no program named "${name}"`);
  return classOf(program, year, batch || '');
}

/** The class a classKey names, or a 400 when its program, year or batch doesn't exist. */
async function classFromKey(classKey) {
  const { programId, year, batch } = parseClassKey(classKey);
  const program = await Program.findById(programId).lean();
  if (!program) throw AppError.badRequest('This class does not exist');
  return classOf(program, year, batch);
}

/** A function from classKey to a readable label, for lists. */
async function classLabeller() {
  const names = new Map((await Program.find({}).lean()).map((p) => [String(p._id), p.name]));
  return (key) => {
    if (!key) return '';
    const { programId, year, batch } = parseClassKey(key);
    return labelOf(names.get(programId) || 'Unknown program', year, batch);
  };
}

/** The classes of a program that reps, timetables or upcoming bookings use. */
async function classesInUse(programId) {
  const inProgram = { $regex: `^${programId}\\|` };
  const [reps, entries, bookings] = await Promise.all([
    User.distinct('classKey', { classKey: inProgram }),
    TimetableEntry.distinct('classKey', { classKey: inProgram }),
    Reservation.distinct('classKey', { classKey: inProgram, date: { $gte: todayStr() } }),
  ]);
  return [...new Set([...reps, ...entries, ...bookings])].map(parseClassKey);
}

/** Saves changes to a program unless they would remove a year or batch that is still used. */
async function updateProgram(id, changes) {
  const program = await Program.findById(id);
  if (!program) throw AppError.notFound('Program not found');
  const next = { years: changes.years ?? program.years, batches: changes.batches ?? program.batches };
  const lost = (await classesInUse(id)).filter(
    (c) => c.year > next.years || (next.batches.length ? !next.batches.includes(c.batch) : c.batch),
  );
  if (lost.length) {
    const labels = lost.map((c) => labelOf('', c.year, c.batch)).sort().join(', ');
    throw new AppError(409, `Student reps, timetables or upcoming bookings still use ${labels} of ${program.name}. Move or remove them first.`, { code: 'PROGRAM_IN_USE' });
  }
  program.set({ ...changes });
  return program.save();
}

async function deleteProgram(id) {
  const program = await Program.findById(id);
  if (!program) throw AppError.notFound('Program not found');
  if ((await classesInUse(id)).length) {
    throw new AppError(409, `${program.name} can't be deleted: student reps, timetables or upcoming bookings still use it.`, { code: 'PROGRAM_IN_USE' });
  }
  await program.deleteOne();
}

module.exports = { classKeyOf, parseClassKey, resolveClass, classFromKey, classLabeller, updateProgram, deleteProgram };
