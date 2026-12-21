/**
 * Runs a paged list query: the page of documents plus the total match count, which is sent in the
 * X-Total-Count header so list responses stay plain arrays.
 */
async function findPage(res, query, countQuery, { limit, skip }) {
  const [items, total] = await Promise.all([query.skip(skip).limit(limit), countQuery]);
  res.set('X-Total-Count', String(total));
  return items;
}

module.exports = { findPage };
