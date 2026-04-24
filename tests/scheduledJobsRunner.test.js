describe('scheduled jobs runner', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('skips overlapping runs for the same job', () => {
    const childProcessFork = jest.fn(() => {
      const handlers = {};
      return {
        pid: 4242,
        kill: jest.fn(),
        on: jest.fn((eventName, callback) => {
          handlers[eventName] = callback;
        }),
        send: jest.fn(),
      };
    });

    jest.doMock('child_process', () => ({
      fork: childProcessFork,
    }));

    const createRunner = require('../src/services/scheduledJobs/runner');
    const store = {
      appendRun: jest.fn((jobId, runRecord) => runRecord),
      getJob: jest.fn(() => ({
        jobId: 'security-report',
        enabled: true,
        parameters: { timeoutMs: 600000 },
      })),
      updateJobStatus: jest.fn(),
      updateRun: jest.fn(),
    };
    const secretStore = {
      getSecretPresence: jest.fn(() => ({
        database: { password: { configured: true } },
        smtp: { password: { configured: true } },
      })),
    };
    const jobRegistry = {
      evaluateJobReadiness: jest.fn(() => ({
        isConfigComplete: true,
        isScheduleValid: true,
        missingFields: [],
      })),
      getSecretSchema: jest.fn(() => ({})),
    };

    const runner = createRunner({ store, secretStore, jobRegistry });

    const firstRun = runner.triggerRun('security-report', 'manual');
    const secondRun = runner.triggerRun('security-report', 'manual');

    expect(firstRun.status).toBe('running');
    expect(secondRun.status).toBe('skipped');
    expect(store.appendRun).toHaveBeenCalledTimes(2);
    expect(childProcessFork).toHaveBeenCalledTimes(1);
  });
});
