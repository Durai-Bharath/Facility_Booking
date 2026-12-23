/** Facility types: the built-in ones plus those the admin added. */
const Facility = require('../models/Facility');
const FacilityType = require('../models/FacilityType');
const AppError = require('../lib/AppError');
const { BUILT_IN_TYPES } = require('../constants/facilityTypes');

/** Every type as { _id?, key, name, kind, builtIn }: built-in first, then by name. */
async function listTypes() {
  const added = await FacilityType.find({}).sort({ name: 1 }).lean();
  return [
    ...BUILT_IN_TYPES.map((t) => ({ ...t, builtIn: true })),
    ...added.map(({ _id, key, name, kind }) => ({ _id, key, name, kind, builtIn: false })),
  ];
}

/** The type with this key, or a 400. */
async function getType(key) {
  const type = (await listTypes()).find((t) => t.key === key);
  if (!type) throw AppError.badRequest(`There is no facility type "${key}"`);
  return type;
}

/** The keys of all types of a kind. */
const keysOfKind = async (kind) => (await listTypes()).filter((t) => t.kind === kind).map((t) => t.key);

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

async function assertNameFree(name, exceptKey = null) {
  if ((await listTypes()).some((t) => t.key !== exceptKey && (same(t.name, name) || (t.builtIn && same(t.key, name))))) {
    throw new AppError(409, `There is already a facility type "${name}"`, { code: 'DUPLICATE' });
  }
}

/** "Smart Board" -> "smart-board", numbered when a renamed type still holds that key. */
async function newKey(name) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'type';
  const taken = new Set((await listTypes()).map((t) => t.key));
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}-${n}`;
  return key;
}

async function addType({ name, kind }) {
  await assertNameFree(name);
  return FacilityType.create({ key: await newKey(name), name, kind });
}

async function find(id) {
  const type = await FacilityType.findById(id);
  if (!type) throw AppError.notFound('Facility type not found');
  return type;
}

/** Only the name can change: the kind decides how existing facilities and bookings work. */
async function renameType(id, name) {
  const type = await find(id);
  await assertNameFree(name, type.key);
  type.name = name;
  return type.save();
}

async function deleteType(id) {
  const type = await find(id);
  const used = await Facility.countDocuments({ type: type.key });
  if (used) {
    throw new AppError(409, `${type.name} can't be deleted: ${used} ${used === 1 ? 'facility has' : 'facilities have'} this type. Delete ${used === 1 ? 'it' : 'them'} first.`, { code: 'TYPE_IN_USE' });
  }
  await type.deleteOne();
}

module.exports = { listTypes, getType, keysOfKind, addType, renameType, deleteType };
