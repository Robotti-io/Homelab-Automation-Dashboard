const { randomUUID } = require('crypto');
const { fork } = require('child_process');
const path = require('path');

const runJobProcessPath = path.join(__dirname, 'process', 'runJob.js');

function createRunnerError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

module.exports = function createRunner({ store, secretStore, jobRegistry }) {
  const activeRuns = new Map();

  function buildSkippedRun(jobId, triggerType) {
    const now = new Date().toISOString();
    const runRecord = {
      runId: randomUUID(),
      triggerType,
      startedAt: now,
      completedAt: now,
      status: 'skipped',
      durationMs: 0,
      summary: 'Skipped because the job is already running.',
      errorMessage: 'Job already running.',
      pid: null,
    };
    store.appendRun(jobId, runRecord);
    return runRecord;
  }

  function finalizeRun(jobId, runId, outcome, payload = {}) {
    const activeRun = activeRuns.get(jobId);
    if (!activeRun || activeRun.completed) {
      return;
    }

    activeRun.completed = true;
    activeRuns.delete(jobId);
    clearTimeout(activeRun.timeoutHandle);

    const completedAt = new Date().toISOString();
    const durationMs = Date.parse(completedAt) - Date.parse(activeRun.startedAt);

    store.updateRun(jobId, runId, {
      completedAt,
      durationMs,
      status: outcome,
      summary: payload.summary || null,
      errorMessage: payload.errorMessage || null,
    });

    store.updateJobStatus(jobId, {
      state: 'idle',
      lastCompletedAt: completedAt,
      lastOutcome: outcome,
      lastError: payload.errorMessage || null,
      currentRunId: null,
    });
  }

  function triggerRun(jobId, triggerType) {
    const job = store.getJob(jobId);
    if (!job) {
      throw createRunnerError('Scheduled job not found.', 404);
    }

    if (!job.enabled && triggerType === 'manual') {
      throw createRunnerError('Scheduled job is disabled.', 400);
    }

    const secretState = secretStore.getSecretPresence(jobId, jobRegistry.getSecretSchema(jobId));
    const readiness = jobRegistry.evaluateJobReadiness(job, secretState);
    if (!readiness.isConfigComplete) {
      throw createRunnerError(`Scheduled job configuration is incomplete: ${readiness.missingFields.join(', ')}`, 400);
    }

    if (!readiness.isScheduleValid) {
      throw createRunnerError('Scheduled job schedule is invalid.', 400);
    }

    if (activeRuns.has(jobId)) {
      return buildSkippedRun(jobId, triggerType);
    }

    const startedAt = new Date().toISOString();
    const runId = randomUUID();
    store.updateJobStatus(jobId, {
      state: 'running',
      lastStartedAt: startedAt,
      lastError: null,
      currentRunId: runId,
    });

    const child = fork(runJobProcessPath, [], {
      cwd: process.cwd(),
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });

    const runRecord = store.appendRun(jobId, {
      runId,
      triggerType,
      startedAt,
      completedAt: null,
      status: 'running',
      durationMs: null,
      summary: null,
      errorMessage: null,
      pid: child.pid,
    });

    const timeoutHandle = setTimeout(() => {
      child.kill('SIGTERM');
      finalizeRun(jobId, runId, 'failed', {
        errorMessage: `Job exceeded timeout of ${job.parameters.timeoutMs} ms.`,
      });
    }, job.parameters.timeoutMs);

    if (typeof timeoutHandle.unref === 'function') {
      timeoutHandle.unref();
    }

    activeRuns.set(jobId, {
      child,
      completed: false,
      startedAt,
      timeoutHandle,
    });

    child.on('message', (message) => {
      if (!message || message.type !== 'result') {
        return;
      }

      finalizeRun(jobId, runId, message.status, {
        summary: message.summary || null,
        errorMessage: message.errorMessage || null,
      });
    });

    child.on('exit', (code, signal) => {
      if (!activeRuns.has(jobId)) {
        return;
      }

      finalizeRun(jobId, runId, 'failed', {
        errorMessage: signal ? `Job process exited with signal ${signal}.` : `Job process exited with code ${code}.`,
      });
    });

    child.send({ type: 'run', jobId, runId });
    return runRecord;
  }

  return {
    triggerRun,
  };
};
