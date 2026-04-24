const jobRegistry = require('../jobRegistry');
const secretStore = require('../secretStore');
const store = require('../store');

async function executeRun(message) {
  const job = store.getJob(message.jobId);
  if (!job) {
    throw new Error('Scheduled job not found.');
  }

  const secretState = secretStore.getSecretPresence(message.jobId, jobRegistry.getSecretSchema(message.jobId));
  const readiness = jobRegistry.evaluateJobReadiness(job, secretState);
  if (!readiness.isConfigComplete) {
    throw new Error(`Scheduled job configuration is incomplete: ${readiness.missingFields.join(', ')}`);
  }

  const execute = jobRegistry.getExecutionHandler(message.jobId);
  const secrets = secretStore.getJobSecrets(message.jobId);
  return execute({
    job,
    runId: message.runId,
    secrets,
  });
}

process.on('message', async (message) => {
  if (!message || message.type !== 'run') {
    return;
  }

  try {
    const result = await executeRun(message);
    if (process.send) {
      process.send({
        type: 'result',
        status: 'success',
        summary: result.summary || 'Scheduled job completed successfully.',
      });
    }
    process.exit(0);
  } catch (error) {
    if (process.send) {
      process.send({
        type: 'result',
        status: 'failed',
        errorMessage: error.message,
      });
    }
    process.exit(1);
  }
});
