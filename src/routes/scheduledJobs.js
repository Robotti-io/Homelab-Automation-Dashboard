const express = require('express');
const controller = require('../controllers').scheduledJobs;
const { validate } = require('../middleware');
const jobRegistry = require('../services/scheduledJobs/jobRegistry');

const router = express.Router();

const jobIdSchema = {
  type: 'object',
  properties: {
    jobId: { type: 'string', enum: jobRegistry.listJobIds() },
  },
  required: ['jobId'],
  additionalProperties: false,
};

function validateJobConfig(req, res, next) {
  const schema = jobRegistry.getConfigUpdateSchema(req.params.jobId);
  return validate(schema)(req, res, next);
}

function validateJobSecrets(req, res, next) {
  const schema = jobRegistry.getSecretUpdateSchema(req.params.jobId);
  return validate(schema)(req, res, next);
}

router.get('/', controller.listJobs);
router.get('/:jobId', validate(jobIdSchema, 'params'), controller.getJob);
router.put('/:jobId/config', validate(jobIdSchema, 'params'), validateJobConfig, controller.updateJobConfig);
router.put('/:jobId/secrets', validate(jobIdSchema, 'params'), validateJobSecrets, controller.updateJobSecrets);
router.post('/:jobId/run', validate(jobIdSchema, 'params'), controller.runJob);
router.get('/:jobId/runs', validate(jobIdSchema, 'params'), controller.getRuns);

module.exports = router;
