const cron = require('node-cron');

module.exports = function createScheduler({ onTrigger }) {
  let tasksByJobId = new Map();

  function stopTasks() {
    tasksByJobId.forEach((task) => {
      task.stop();
      if (typeof task.destroy === 'function') {
        task.destroy();
      }
    });
  }

  function refresh(jobs) {
    const nextTasks = new Map();

    jobs.forEach((job) => {
      if (!job.validation?.schedulable) {
        return;
      }

      nextTasks.set(job.jobId, cron.schedule(job.schedule.cron, () => {
        Promise.resolve(onTrigger(job.jobId)).catch(() => undefined);
      }, {
        timezone: job.schedule.timezone,
      }));
    });

    stopTasks();
    tasksByJobId = nextTasks;
  }

  function getNextRunAt(jobId) {
    const task = tasksByJobId.get(jobId);
    if (!task || typeof task.getNextRun !== 'function') {
      return null;
    }

    const nextRun = task.getNextRun();
    return nextRun instanceof Date ? nextRun.toISOString() : null;
  }

  return {
    getNextRunAt,
    refresh,
  };
};
