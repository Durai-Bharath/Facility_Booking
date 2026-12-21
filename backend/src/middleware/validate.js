const AppError = require('../lib/AppError');

const PARTS = ['params', 'query', 'body'];

function describeIssue(part, issue) {
  const field = issue.path.length ? issue.path.join('.') : part;
  return { field, message: issue.message };
}

/**
 * Validate and normalise request input with zod schemas: validate({ params, query, body }).
 * Parsed values replace the originals, so handlers only ever see validated, typed data.
 * Unknown keys are dropped by the schemas and never reach the database.
 */
function validate(schemas) {
  return (req, res, next) => {
    const details = [];
    for (const part of PARTS) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        details.push(...result.error.issues.map((issue) => describeIssue(part, issue)));
      } else if (part === 'body') {
        req.body = result.data;
      } else {
        // req.query is a getter in Express 5; shadow it with the parsed value.
        Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true, enumerable: true });
      }
    }
    if (details.length) {
      const first = details[0];
      return next(new AppError(400, `${first.field} ${first.message}`, { code: 'VALIDATION_ERROR', details }));
    }
    return next();
  };
}

module.exports = { validate };
