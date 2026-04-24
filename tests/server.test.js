process.env.GITLAB_API_URL = 'http://example.com';
process.env.GITLAB_ACCESS_TOKEN = 'dummy';
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../src/server');

const clientIndexPath = path.join(process.cwd(), 'dist', 'index.html');
const clientIndexMarkup = fs.readFileSync(clientIndexPath, 'utf8');
const scriptPath = clientIndexMarkup.match(/<script[^>]+src="([^"]+)"/)?.[1];
const stylesheetPath = clientIndexMarkup.match(/<link[^>]+href="([^"]+\.css)"/)?.[1];

describe('Server startup', () => {
  test('GET / responds with HTML dashboard', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/html/);
    expect(res.text).toContain('Homelab Automation Dashboard');
  });

  test('GET built frontend script serves javascript', async () => {
    expect(scriptPath).toBeTruthy();

    const res = await request(app).get(scriptPath);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });

  test('GET built frontend stylesheet serves css', async () => {
    expect(stylesheetPath).toBeTruthy();

    const res = await request(app).get(stylesheetPath);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/css/);
  });
});
