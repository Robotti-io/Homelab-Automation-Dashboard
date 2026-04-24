const jobRegistry = require('./jobRegistry');
const store = require('./store');
const secretStore = require('./secretStore');
const createScheduler = require('./scheduler');
const createRunner = require('./runner');

let initialized = false;

function createServiceError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

const scheduler = createScheduler({
  onTrigger(jobId) {
    runner.triggerRun(jobId, 'scheduled');
  },
});

const runner = createRunner({
  store,
  secretStore,
  jobRegistry,
});

function hydrateJob(job) {
  const secretSchema = jobRegistry.getSecretSchema(job.jobId);
  const secretState = secretStore.getSecretPresence(job.jobId, secretSchema);
  const validation = jobRegistry.evaluateJobReadiness(job, secretState);
  const nextRunAt = scheduler.getNextRunAt(job.jobId);

  return {
    ...job,
    nextRunAt,
    secrets: secretState,
    validation,
  };
}

function getAllHydratedJobs() {
  return store.readJobs().map(hydrateJob);
}

function refreshScheduler() {
  if (process.env.NODE_ENV === 'test') {
    scheduler.refresh([]);
    return;
  }

  scheduler.refresh(getAllHydratedJobs());
}

function resetStaleRunningState() {
  const jobs = store.readJobs();
  const runs = store.readRunState();
  let jobsChanged = false;
  let runsChanged = false;

  const nextJobs = jobs.map((job) => {
    if (job.status.state !== 'running') {
      return job;
    }

    jobsChanged = true;
    return {
      ...job,
      status: {
        ...job.status,
        state: 'idle',
        currentRunId: null,
        lastOutcome: 'failed',
        lastError: 'Application restarted before the scheduled job completed.',
      },
    };
  });

  const nextRunsByJobId = { ...runs.runsByJobId };
  Object.keys(nextRunsByJobId).forEach((jobId) => {
    const nextRuns = nextRunsByJobId[jobId].map((run) => {
      if (run.status !== 'running') {
        return run;
      }

      runsChanged = true;
      return {
        ...run,
        status: 'failed',
        completedAt: run.completedAt || new Date().toISOString(),
        errorMessage: 'Application restarted before the scheduled job completed.',
      };
    });
    nextRunsByJobId[jobId] = nextRuns;
  });

  if (jobsChanged) {
    store.writeJobs(nextJobs);
  }

  if (runsChanged) {
    store.writeRunState({ version: runs.version, runsByJobId: nextRunsByJobId });
  }
}

function initialize() {
  if (initialized) {
    return;
  }

  store.initialize();
  secretStore.initialize();
  resetStaleRunningState();
  refreshScheduler();
  initialized = true;
}

function assertKnownJob(jobId) {
  const job = store.getJob(jobId);
  if (!job) {
    throw createServiceError('Scheduled job not found.', 404);
  }
  return job;
}

function listJobs() {
  initialize();
  return { jobs: getAllHydratedJobs() };
}

function getJob(jobId) {
  initialize();
  const job = assertKnownJob(jobId);
  return {
    job: hydrateJob(job),
    runs: store.getRuns(jobId),
  };
}

function updateJobConfig(jobId, payload) {
  initialize();
  const currentJob = assertKnownJob(jobId);
  const nextJob = jobRegistry.buildUpdatedJob(currentJob, payload);
  store.saveJob(nextJob);
  refreshScheduler();
  return {
    job: hydrateJob(store.getJob(jobId)),
  };
}

function updateJobSecrets(jobId, payload) {
  initialize();
  assertKnownJob(jobId);

  if (!secretStore.hasPassphraseConfigured()) {
    throw createServiceError('SCHEDULED_JOBS_SECRET_PASSPHRASE must be set before saving scheduled job secrets.', 400);
  }

  secretStore.updateJobSecrets(jobId, payload.secrets || {});
  refreshScheduler();
  return {
    job: hydrateJob(store.getJob(jobId)),
  };
}

function runJob(jobId) {
  initialize();
  assertKnownJob(jobId);
  const run = runner.triggerRun(jobId, 'manual');
  return {
    job: hydrateJob(store.getJob(jobId)),
    run,
  };
}

function getRuns(jobId) {
  initialize();
  assertKnownJob(jobId);
  return {
    jobId,
    runs: store.getRuns(jobId),
  };
}

module.exports = {
  createServiceError,
  getJob,
  getRuns,
  initialize,
  listJobs,
  runJob,
  scheduler,
  secretStore,
  store,
  updateJobConfig,
  updateJobSecrets,
};
