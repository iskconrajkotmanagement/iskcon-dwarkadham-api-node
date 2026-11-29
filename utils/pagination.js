/**
 * Helper to calculate pagination parameters from request query
 * @param {Object} query - req.query object
 * @param {number} defaultLimit - default items per page
 * @returns {Object} { page, limit, skip }
 */
export const getPagination = (query, defaultLimit = 10) => {
  const page = parseInt(query.page) || 1;
  const limit = parseInt(query.limit) || defaultLimit;
  const skip = (page - 1) * limit;
  
  return { page, limit, skip };
};
