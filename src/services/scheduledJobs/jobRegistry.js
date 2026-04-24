const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const cron = require('node-cron');
const analyticsReport = require('./jobs/analyticsReport');
const securityReport = require('./jobs/securityReport');

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);

const DEFAULT_TIMEZONE = 'America/New_York';
const DEFAULT_TIMEOUT_MS = Number.parseInt(process.env.SCHEDULED_JOBS_DEFAULT_TIMEOUT_MS || '600000', 10);
const RUN_HISTORY_LIMIT = Number.parseInt(process.env.SCHEDULED_JOBS_RUN_HISTORY_LIMIT || '25', 10);

const scheduleSchema = {
  type: 'object',
  properties: {
    cron: { type: 'string', minLength: 1 },
    timezone: { type: 'string', minLength: 1 },
  },
  required: ['cron', 'timezone'],
  additionalProperties: false,
};

const databaseSchema = {
  type: 'object',
  properties: {
    host: { type: 'string' },
    port: { type: 'integer', minimum: 1, maximum: 65535 },
    user: { type: 'string' },
    name: { type: 'string' },
  },
  required: ['host', 'port', 'user', 'name'],
  additionalProperties: false,
};

const smtpSchema = {
  type: 'object',
  properties: {
    host: { type: 'string' },
    port: { type: 'integer', minimum: 1, maximum: 65535 },
    secure: { type: 'boolean' },
    user: { type: 'string' },
    requireTls: { type: 'boolean' },
  },
  required: ['host', 'port', 'secure', 'user', 'requireTls'],
  additionalProperties: false,
};

const emailSchema = {
  type: 'object',
  properties: {
    from: { type: 'string' },
    to: {
      type: 'array',
      items: { type: 'string' },
    },
    subjectPrefix: { type: 'string' },
  },
  required: ['from', 'to', 'subjectPrefix'],
  additionalProperties: false,
};

const secretSchema = {
  type: 'object',
  properties: {
    database: {
      type: 'object',
      properties: {
        password: { type: 'string', minLength: 1 },
      },
      additionalProperties: false,
    },
    smtp: {
      type: 'object',
      properties: {
        password: { type: 'string', minLength: 1 },
      },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function deepMerge(baseValue, patchValue) {
  if (Array.isArray(patchValue)) {
    return patchValue.slice();
  }

  if (!patchValue || typeof patchValue !== 'object') {
    return patchValue;
  }

  const source = baseValue && typeof baseValue === 'object' ? baseValue : {};
  const nextValue = { ...source };
  Object.keys(patchValue).forEach((key) => {
    nextValue[key] = deepMerge(source[key], patchValue[key]);
  });
  return nextValue;
}

function normalizeStatus(status) {
  const nextStatus = status && typeof status === 'object' ? status : {};
  return {
    state: nextStatus.state || 'idle',
    lastStartedAt: nextStatus.lastStartedAt || null,
    lastCompletedAt: nextStatus.lastCompletedAt || null,
    lastOutcome: nextStatus.lastOutcome || null,
    lastError: nextStatus.lastError || null,
    currentRunId: nextStatus.currentRunId || null,
  };
}

function buildConfigUpdateSchema(parameterSchema) {
  return {
    type: 'object',
    properties: {
      enabled: { type: 'boolean' },
      schedule: scheduleSchema,
      parameters: parameterSchema,
    },
    required: ['enabled', 'schedule', 'parameters'],
    additionalProperties: false,
  };
}

function buildSecretPatchSchema(schemaNode) {
  if (schemaNode.type === 'string') {
    return clone(schemaNode);
  }

  const properties = {};
  Object.keys(schemaNode.properties || {}).forEach((key) => {
    properties[key] = buildSecretPatchSchema(schemaNode.properties[key]);
  });

  return {
    type: 'object',
    properties,
    additionalProperties: false,
  };
}

function supportedTimezones() {
  return Intl.supportedValuesOf('timeZone');
}

const definitions = {
  'security-report': {
    jobType: 'security-report',
    name: 'Security Reporting',
    execute: securityReport.execute,
    parameterSchema: {
      type: 'object',
      properties: {
        timeoutMs: { type: 'integer', minimum: 1000 },
        hostnames: {
          type: 'array',
          items: { type: 'string' },
        },
        windowHours: { type: 'integer', minimum: 1 },
        topN: { type: 'integer', minimum: 1 },
        thresholds: {
          type: 'object',
          properties: {
            invalidRequests: { type: 'integer', minimum: 1 },
            totalRequests: { type: 'integer', minimum: 1 },
            invalidPct: { type: 'number', minimum: 0 },
            distinctInvalidPaths: { type: 'integer', minimum: 1 },
            minRequestsForRate: { type: 'integer', minimum: 1 },
            hourlyBurstThreshold: { type: 'integer', minimum: 1 },
          },
          required: ['invalidRequests', 'totalRequests', 'invalidPct', 'distinctInvalidPaths', 'minRequestsForRate', 'hourlyBurstThreshold'],
          additionalProperties: false,
        },
        email: emailSchema,
        database: databaseSchema,
        smtp: smtpSchema,
      },
      required: ['timeoutMs', 'hostnames', 'windowHours', 'topN', 'thresholds', 'email', 'database', 'smtp'],
      additionalProperties: false,
    },
    secretSchema,
    defaults: {
      enabled: false,
      schedule: {
        cron: '0 7 * * *',
        timezone: DEFAULT_TIMEZONE,
      },
      parameters: {
        timeoutMs: DEFAULT_TIMEOUT_MS,
        hostnames: [],
        windowHours: 24,
        topN: 15,
        thresholds: {
          invalidRequests: 25,
          totalRequests: 500,
          invalidPct: 90,
          distinctInvalidPaths: 20,
          minRequestsForRate: 10,
          hourlyBurstThreshold: 20,
        },
        email: {
          from: '',
          to: [],
          subjectPrefix: '[Security Report]',
        },
        database: {
          host: '127.0.0.1',
          port: 3306,
          user: '',
          name: 'logger',
        },
        smtp: {
          host: '',
          port: 587,
          secure: false,
          user: '',
          requireTls: true,
        },
      },
    },
    getRequiredFields(job, secretState) {
      const missingFields = [];

      if (!Array.isArray(job.parameters.hostnames) || job.parameters.hostnames.length === 0) {
        missingFields.push('parameters.hostnames');
      }

      if (!secretState.database.password.configured) {
        missingFields.push('secrets.database.password');
      }

      if (!secretState.smtp.password.configured) {
        missingFields.push('secrets.smtp.password');
      }

      return missingFields;
    },
  },
  'analytics-report': {
    jobType: 'analytics-report',
    name: 'Analytics Reporting',
    execute: analyticsReport.execute,
    parameterSchema: {
      type: 'object',
      properties: {
        timeoutMs: { type: 'integer', minimum: 1000 },
        lookbackDays: { type: 'integer', minimum: 1 },
        topN: { type: 'integer', minimum: 1 },
        email: emailSchema,
        database: databaseSchema,
        smtp: smtpSchema,
      },
      required: ['timeoutMs', 'lookbackDays', 'topN', 'email', 'database', 'smtp'],
      additionalProperties: false,
    },
    secretSchema,
    defaults: {
      enabled: false,
      schedule: {
        cron: '0 7 * * *',
        timezone: DEFAULT_TIMEZONE,
      },
      parameters: {
        timeoutMs: DEFAULT_TIMEOUT_MS,
        lookbackDays: 30,
        topN: 10,
        email: {
          from: '',
          to: [],
          subjectPrefix: '[Robotti Analytics Report]',
        },
        database: {
          host: '127.0.0.1',
          port: 3306,
          user: '',
          name: 'analytics',
        },
        smtp: {
          host: '',
          port: 587,
          secure: false,
          user: '',
          requireTls: true,
        },
      },
    },
    getRequiredFields(job, secretState) {
      const missingFields = [];

      if (!secretState.database.password.configured) {
        missingFields.push('secrets.database.password');
      }

      if (!secretState.smtp.password.configured) {
        missingFields.push('secrets.smtp.password');
      }

      return missingFields;
    },
  },
};

const validators = {};
Object.keys(definitions).forEach((jobId) => {
  validators[jobId] = {
    config: ajv.compile(buildConfigUpdateSchema(definitions[jobId].parameterSchema)),
  };
});

function getDefinition(jobId) {
  const definition = definitions[jobId];
  if (!definition) {
    throw new Error(`Unsupported scheduled job type: ${jobId}`);
  }
  return definition;
}

function listJobIds() {
  return Object.keys(definitions);
}

function listDefaultJobs() {
  return listJobIds().map((jobId) => normalizeJob({ jobId }));
}

function validateNormalizedJob(job) {
  const validator = validators[job.jobId].config;
  const valid = validator({
    enabled: job.enabled,
    schedule: job.schedule,
    parameters: job.parameters,
  });

  if (!valid) {
    throw new Error(`Invalid scheduled job configuration for ${job.jobId}: ${ajv.errorsText(validator.errors)}`);
  }

  if (!cron.validate(job.schedule.cron)) {
    throw new Error(`The cron expression for ${job.jobId} is invalid.`);
  }

  if (!supportedTimezones().includes(job.schedule.timezone)) {
    throw new Error(`The timezone for ${job.jobId} is invalid.`);
  }
}

function normalizeJob(storedJob) {
  const definition = getDefinition(storedJob.jobId);
  const nextJob = {
    jobId: storedJob.jobId,
    jobType: definition.jobType,
    name: definition.name,
    enabled: definition.defaults.enabled,
    schedule: clone(definition.defaults.schedule),
    parameters: clone(definition.defaults.parameters),
    status: normalizeStatus(storedJob.status),
  };

  if (storedJob && typeof storedJob === 'object') {
    nextJob.enabled = typeof storedJob.enabled === 'boolean' ? storedJob.enabled : nextJob.enabled;
    nextJob.schedule = deepMerge(nextJob.schedule, storedJob.schedule || {});
    nextJob.parameters = deepMerge(nextJob.parameters, storedJob.parameters || {});
    nextJob.status = normalizeStatus(storedJob.status);
  }

  validateNormalizedJob(nextJob);
  return nextJob;
}

function buildUpdatedJob(currentJob, payload) {
  return normalizeJob({
    ...currentJob,
    enabled: payload.enabled,
    schedule: payload.schedule,
    parameters: payload.parameters,
    status: currentJob.status,
  });
}

function getConfigUpdateSchema(jobId) {
  return buildConfigUpdateSchema(getDefinition(jobId).parameterSchema);
}

function getSecretSchema(jobId) {
  return clone(getDefinition(jobId).secretSchema);
}

function getSecretUpdateSchema(jobId) {
  return {
    type: 'object',
    properties: {
      secrets: buildSecretPatchSchema(getDefinition(jobId).secretSchema),
    },
    required: ['secrets'],
    additionalProperties: false,
  };
}

function evaluateJobReadiness(job, secretState) {
  const definition = getDefinition(job.jobId);
  const missingFields = definition.getRequiredFields(job, secretState);
  const isScheduleValid = cron.validate(job.schedule.cron) && supportedTimezones().includes(job.schedule.timezone);

  return {
    isConfigComplete: missingFields.length === 0,
    isScheduleValid,
    missingFields,
    schedulable: Boolean(job.enabled && isScheduleValid && missingFields.length === 0),
  };
}

function getExecutionHandler(jobId) {
  return getDefinition(jobId).execute;
}

function getRunHistoryLimit() {
  return RUN_HISTORY_LIMIT;
}

module.exports = {
  buildUpdatedJob,
  evaluateJobReadiness,
  getConfigUpdateSchema,
  getExecutionHandler,
  getRunHistoryLimit,
  getSecretSchema,
  getSecretUpdateSchema,
  listDefaultJobs,
  listJobIds,
  normalizeJob,
};
