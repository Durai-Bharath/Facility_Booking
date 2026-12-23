const Course = require('../models/Course');
const schemas = require('../validators/schemas');

/** Adds many courses. One bad row doesn't stop the others: it is returned in `failed` with the reason. */
async function addCourses(rows) {
  const created = [];
  const failed = [];
  const known = new Set(await Course.distinct('code'));
  for (const row of rows) {
    const parsed = schemas.academic.createCourse.body.safeParse(row);
    if (!parsed.success) {
      const [issue] = parsed.error.issues;
      failed.push({ code: String(row.code ?? '').trim() || '?', reason: `${issue.path.join('.')} ${issue.message}` });
      continue;
    }
    const { code } = parsed.data;
    try {
      if (known.has(code)) throw Object.assign(new Error(), { code: 11000 });
      await Course.create(parsed.data);
      known.add(code);
      created.push(code);
    } catch (err) {
      if (err.code !== 11000) throw err;
      failed.push({ code, reason: created.includes(code) ? 'Duplicate in this upload' : 'Already in the course list' });
    }
  }
  return { created, failed };
}

module.exports = { addCourses };
