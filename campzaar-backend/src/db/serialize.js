function serialize(value) {
  if (Array.isArray(value)) return value.map(serialize);
  if (!value || typeof value !== "object" || value instanceof Date) return value;

  const result = value.toObject ? value.toObject() : { ...value };
  delete result._id;
  delete result.__v;
  Object.keys(result).forEach((key) => {
    result[key] = serialize(result[key]);
  });
  return result;
}

module.exports = serialize;
