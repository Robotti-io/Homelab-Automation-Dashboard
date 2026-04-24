const fs = require('fs');
const os = require('os');
const path = require('path');

describe('scheduled jobs service', () => {
  const originalCwd = process.cwd();
  const originalEnv = process.env;
  let tempDir;

  beforeEach(() => {
    jest.resetModules();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scheduled-jobs-service-'));
    process.chdir(tempDir);
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      SCHEDULED_JOBS_SECRET_PASSPHRASE: 'test-passphrase',
    };
  });

  afterEach(() => {
    process.chdir(originalCwd);
    process.env = originalEnv;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test('initializes default jobs in an incomplete but visible state', () => {
    const service = require('../src/services/scheduledJobs');

    const result = service.listJobs();

    expect(result.jobs).toHaveLength(2);
    expect(result.jobs[0].jobId).toBe('security-report');
    expect(result.jobs[0].validation.isConfigComplete).toBe(false);
    expect(result.jobs[0].validation.missingFields).toContain('parameters.hostnames');
    expect(result.jobs[0].secrets.database.password.configured).toBe(false);

    expect(fs.existsSync(path.join(tempDir, 'data', 'scheduled-jobs.json'))).toBe(true);
    expect(fs.existsSync(path.join(tempDir, 'data', 'scheduled-job-runs.json'))).toBe(true);
  });

  test('stores secrets encrypted and returns configured metadata without plaintext readback', () => {
    const service = require('../src/services/scheduledJobs');

    service.updateJobSecrets('security-report', {
      secrets: {
        database: { password: 'db-secret' },
        smtp: { password: 'smtp-secret' },
      },
    });

    const result = service.getJob('security-report');
    const encryptedFile = fs.readFileSync(path.join(tempDir, 'data', 'scheduled-job-secrets.enc.json'), 'utf8');

    expect(result.job.secrets.database.password.configured).toBe(true);
    expect(result.job.secrets.smtp.password.configured).toBe(true);
    expect(JSON.stringify(result.job)).not.toContain('db-secret');
    expect(JSON.stringify(result.job)).not.toContain('smtp-secret');
    expect(encryptedFile).not.toContain('db-secret');
    expect(encryptedFile).not.toContain('smtp-secret');
  });
});
