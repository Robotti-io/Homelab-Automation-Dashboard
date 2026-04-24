process.env.GITLAB_API_URL = 'http://example.com';
process.env.GITLAB_ACCESS_TOKEN = 'dummy';

const request = require('supertest');
const app = require('../src/server');

describe('Server JSON body limit', () => {
  test('returns 413 with a structured error when a JSON payload exceeds the configured limit', async () => {
    const oversizedContent = 'x'.repeat(5 * 1024 * 1024 + 1024);

    const res = await request(app)
      .post('/api/inventory/imports/preview')
      .set('Content-Type', 'application/json')
      .send({
        sourceType: 'opnsense',
        fileName: 'config.xml',
        content: oversizedContent,
      });

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      success: false,
      error: 'Request body exceeds the configured JSON limit of 5mb.',
    });
  });
});
