function createRes() {
  const res = { statusCode: 200, body: undefined };
  res.status = jest.fn(code => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn(payload => {
    res.body = payload;
    return res;
  });
  return res;
}

describe('middleware validate', () => {
  test('returns 400 with Ajv errors when invalid (default property=body)', () => {
    const validate = require('../src/middleware/validate');

    const schema = {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name'],
      additionalProperties: false,
    };

    const mw = validate(schema);
    const req = { body: {} };
    const res = createRes();
    const next = jest.fn();

    mw(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.body.success).toBe(false);
    expect(Array.isArray(res.body.error)).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  test('calls next() when valid and supports custom property', () => {
    const validate = require('../src/middleware/validate');

    const schema = {
      type: 'object',
      properties: { page: { type: 'integer', minimum: 1 } },
      required: ['page'],
      additionalProperties: false,
    };

    const mw = validate(schema, 'query');
    const req = { query: { page: 1 } };
    const res = createRes();
    const next = jest.fn();

    mw(req, res, next);

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });
});
