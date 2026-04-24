const fs = require('fs');
const path = require('path');
const jobRegistry = require('./jobRegistry');

const DATA_DIR = path.join(process.cwd(), 'data');
const JOBS_FILE = path.join(DATA_DIR, 'scheduled-jobs.json');
const RUNS_FILE = path.join(DATA_DIR, 'scheduled-job-runs.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson(filePath, fallbackValue) {
  ensureDataDir();

  if (!fs.existsSync(filePath)) {
    return fallbackValue;
  }

  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallbackValue;
  }
}

function writeJson(filePath, payload) {
  ensureDataDir();
  const tempFile = `${filePath}.tmp`;
  const backupFile = `${filePath}.bak`;

  fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2));
  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, backupFile);
  }
  fs.renameSync(tempFile, filePath);
}

function normalizeJobs(rawJobs) {
  const storedJobsById = new Map();
  const storedJobs = Array.isArray(rawJobs?.jobs) ? rawJobs.jobs : [];

  storedJobs.forEach((job) => {
    if (job && typeof job.jobId === 'string') {
      storedJobsById.set(job.jobId, job);
    }
  });

  return jobRegistry.listDefaultJobs().map((defaultJob) => jobRegistry.normalizeJob(storedJobsById.get(defaultJob.jobId) || defaultJob));
}

function normalizeRunState(rawState) {
  const state = rawState && typeof rawState === 'object' ? rawState : {};
  const runsByJobId = {};

  jobRegistry.listJobIds().forEach((jobId) => {
    runsByJobId[jobId] = Array.isArray(state.runsByJobId?.[jobId]) ? state.runsByJobId[jobId] : [];
  });

  return {
    version: 1,
    runsByJobId,
  };
}

function initialize() {
  ensureDataDir();

  if (!fs.existsSync(JOBS_FILE)) {
    writeJobs(jobRegistry.listDefaultJobs());
  }

  if (!fs.existsSync(RUNS_FILE)) {
    writeRunState(normalizeRunState({}));
  }
}

function readJobs() {
  initialize();
  return normalizeJobs(readJson(JOBS_FILE, { jobs: [] }));
}

function writeJobs(jobs) {
  writeJson(JOBS_FILE, {
    version: 1,
    jobs: jobs.map((job) => jobRegistry.normalizeJob(job)),
  });
}

function getJob(jobId) {
  return readJobs().find((job) => job.jobId === jobId) || null;
}

function saveJob(job) {
  const jobs = readJobs();
  const nextJobs = jobs.map((currentJob) => (currentJob.jobId === job.jobId ? jobRegistry.normalizeJob(job) : currentJob));
  writeJobs(nextJobs);
}

function updateJobStatus(jobId, statusPatch) {
  const job = getJob(jobId);
  if (!job) {
    return null;
  }

  saveJob({
    ...job,
    status: {
      ...job.status,
      ...statusPatch,
    },
  });

  return getJob(jobId);
}

function readRunState() {
  initialize();
  return normalizeRunState(readJson(RUNS_FILE, {}));
}

function writeRunState(state) {
  writeJson(RUNS_FILE, normalizeRunState(state));
}

function getRuns(jobId) {
  return readRunState().runsByJobId[jobId] || [];
}

function appendRun(jobId, runRecord) {
  const state = readRunState();
  const nextRuns = [runRecord, ...(state.runsByJobId[jobId] || [])].slice(0, jobRegistry.getRunHistoryLimit());
  state.runsByJobId[jobId] = nextRuns;
  writeRunState(state);
  return nextRuns[0];
}

function updateRun(jobId, runId, patch) {
  const state = readRunState();
  state.runsByJobId[jobId] = (state.runsByJobId[jobId] || []).map((run) => {
    if (run.runId !== runId) {
      return run;
    }

    return {
      ...run,
      ...patch,
    };
  });
  writeRunState(state);
  return (state.runsByJobId[jobId] || []).find((run) => run.runId === runId) || null;
}

module.exports = {
  appendRun,
  getJob,
  getRuns,
  initialize,
  readJobs,
  readRunState,
  saveJob,
  updateJobStatus,
  updateRun,
  writeJobs,
  writeRunState,
};
