const service = require('../services').scheduledJobs;

function resolveScheduledJobsErrorStatus(error) {
  if (error && Number.isInteger(error.statusCode)) {
    return error.statusCode;
  }

  if (error && typeof error.message === 'string') {
    if (error.message === 'Scheduled job not found.') {
      return 404;
    }

    if (
      error.message.includes('invalid') ||
      error.message.includes('incomplete') ||
      error.message.includes('must be set') ||
      error.message.includes('required') ||
      error.message.includes('disabled')
    ) {
      return 400;
    }
  }

  return 500;
}

exports.listJobs = function listJobs(req, res) {
  try {
    return res.json({ success: true, data: service.listJobs() });
  } catch (error) {
    return res.status(resolveScheduledJobsErrorStatus(error)).json({ success: false, error: error.message });
  }
};

exports.getJob = function getJob(req, res) {
  try {
    return res.json({ success: true, data: service.getJob(req.params.jobId) });
  } catch (error) {
    return res.status(resolveScheduledJobsErrorStatus(error)).json({ success: false, error: error.message });
  }
};

exports.updateJobConfig = function updateJobConfig(req, res) {
  try {
    return res.json({ success: true, data: service.updateJobConfig(req.params.jobId, req.body || {}) });
  } catch (error) {
    return res.status(resolveScheduledJobsErrorStatus(error)).json({ success: false, error: error.message });
  }
};

exports.updateJobSecrets = function updateJobSecrets(req, res) {
  try {
    return res.json({ success: true, data: service.updateJobSecrets(req.params.jobId, req.body || {}) });
  } catch (error) {
    return res.status(resolveScheduledJobsErrorStatus(error)).json({ success: false, error: error.message });
  }
};

exports.runJob = function runJob(req, res) {
  try {
    return res.json({ success: true, data: service.runJob(req.params.jobId) });
  } catch (error) {
    return res.status(resolveScheduledJobsErrorStatus(error)).json({ success: false, error: error.message });
  }
};

exports.getRuns = function getRuns(req, res) {
  try {
    return res.json({ success: true, data: service.getRuns(req.params.jobId) });
  } catch (error) {
    return res.status(resolveScheduledJobsErrorStatus(error)).json({ success: false, error: error.message });
  }
};
