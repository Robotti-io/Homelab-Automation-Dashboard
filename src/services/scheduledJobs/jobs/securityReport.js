const {
  buildTable,
  createDatabaseConnection,
  deliverEmail,
  escapeHtml,
  formatDateTime,
  formatNumber,
  formatPct,
  timedQuery,
} = require('./reportShared');

const MAX_TOP_N = 50;

function normalizeTopN(value) {
  return Math.max(1, Math.min(Number(value || 0), MAX_TOP_N));
}

function sortDescending(leftValue, rightValue) {
  return Number(rightValue || 0) - Number(leftValue || 0);
}

function calculateBotScore(row, thresholds) {
  let score = 0;
  if (Number(row.invalid_requests) >= thresholds.invalidRequests) score += 35;
  if (Number(row.total_requests) >= thresholds.totalRequests) score += 25;
  if (Number(row.invalid_pct) >= thresholds.invalidPct) score += 25;
  if (Number(row.distinct_invalid_paths) >= thresholds.distinctInvalidPaths) score += 15;
  return Math.min(score, 100);
}

function buildHostnameFilter(hostnames) {
  const placeholders = hostnames.map(() => '?').join(', ');
  return {
    whereClause: `
      r.hostname IN (${placeholders})
      AND r.ip NOT IN ('127.0.0.1', '::1')
      AND r.requestTime >= NOW() - INTERVAL ? HOUR
    `,
    params: [...hostnames],
  };
}

async function collectReportData(connection, job) {
  const { hostnames, windowHours, thresholds } = job.parameters;
  const topN = normalizeTopN(job.parameters.topN);
  const filter = buildHostnameFilter(hostnames);
  const baseParams = [...filter.params, windowHours];

  const [overviewRows, ipSummary, topInvalidPaths, hourlyBursts, methodMix] = await Promise.all([
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'overview',
      sql: `
      SELECT
        COUNT(*) AS total_requests,
        SUM(CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END) AS valid_requests,
        SUM(CASE WHEN l.id IS NULL THEN 1 ELSE 0 END) AS invalid_requests,
        COUNT(DISTINCT r.ip) AS distinct_ips,
        COUNT(DISTINCT CASE WHEN l.id IS NULL THEN r.ip END) AS ips_with_invalid_requests
      FROM logger.app_requests r
      LEFT JOIN logger.app_logs l ON l.requestID = r.id
      WHERE ${filter.whereClause}
    `,
      params: baseParams,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'ip summary',
      sql: `
      SELECT
        r.ip,
        COUNT(*) AS total_requests,
        SUM(CASE WHEN l.id IS NOT NULL THEN 1 ELSE 0 END) AS valid_requests,
        SUM(CASE WHEN l.id IS NULL THEN 1 ELSE 0 END) AS invalid_requests,
        COUNT(DISTINCT r.path) AS distinct_paths,
        COUNT(DISTINCT CASE WHEN l.id IS NULL THEN r.path END) AS distinct_invalid_paths,
        ROUND(100.0 * SUM(CASE WHEN l.id IS NULL THEN 1 ELSE 0 END) / COUNT(*), 2) AS invalid_pct,
        MIN(r.requestTime) AS first_seen,
        MAX(r.requestTime) AS last_seen
      FROM logger.app_requests r
      LEFT JOIN logger.app_logs l ON l.requestID = r.id
      WHERE ${filter.whereClause}
      GROUP BY r.ip
      ORDER BY invalid_requests DESC, total_requests DESC
    `,
      params: baseParams,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'top invalid paths',
      sql: `
      SELECT
        r.path,
        COUNT(*) AS invalid_requests,
        COUNT(DISTINCT r.ip) AS distinct_ips
      FROM logger.app_requests r
      LEFT JOIN logger.app_logs l ON l.requestID = r.id
      WHERE ${filter.whereClause}
        AND l.id IS NULL
      GROUP BY r.path
      ORDER BY invalid_requests DESC
      LIMIT ${topN}
    `,
      params: baseParams,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'hourly bursts',
      sql: `
      SELECT
        r.ip,
        DATE_FORMAT(r.requestTime, '%Y-%m-%d %H:00:00') AS hour_bucket,
        COUNT(*) AS requests_in_hour
      FROM logger.app_requests r
      WHERE ${filter.whereClause}
      GROUP BY r.ip, DATE_FORMAT(r.requestTime, '%Y-%m-%d %H:00:00')
      HAVING COUNT(*) >= ?
      ORDER BY requests_in_hour DESC, r.ip
      LIMIT ${topN}
    `,
      params: [...baseParams, thresholds.hourlyBurstThreshold],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'method mix',
      sql: `
      SELECT
        r.method,
        COUNT(*) AS count
      FROM logger.app_requests r
      WHERE ${filter.whereClause}
      GROUP BY r.method
      ORDER BY count DESC
    `,
      params: baseParams,
    }),
  ]);

  const rankedIps = ipSummary.map((row) => ({
    ...row,
    bot_score: calculateBotScore(row, thresholds),
    needs_review:
      Number(row.invalid_requests) >= thresholds.invalidRequests ||
      Number(row.total_requests) >= thresholds.totalRequests ||
      Number(row.invalid_pct) >= thresholds.invalidPct ||
      Number(row.distinct_invalid_paths) >= thresholds.distinctInvalidPaths,
  }));

  const overview = overviewRows[0] || {
    total_requests: 0,
    valid_requests: 0,
    invalid_requests: 0,
    distinct_ips: 0,
    ips_with_invalid_requests: 0,
  };

  return {
    overview,
    blockCandidates: rankedIps
      .filter((row) => row.needs_review)
      .sort((left, right) => (
        sortDescending(left.bot_score, right.bot_score)
        || sortDescending(left.invalid_requests, right.invalid_requests)
        || sortDescending(left.total_requests, right.total_requests)
      ))
      .slice(0, topN),
    topInvalidIps: [...rankedIps]
      .sort((left, right) => (
        sortDescending(left.invalid_requests, right.invalid_requests)
        || sortDescending(left.invalid_pct, right.invalid_pct)
      ))
      .slice(0, topN),
    topVolumeIps: [...rankedIps]
      .sort((left, right) => (
        sortDescending(left.total_requests, right.total_requests)
        || sortDescending(left.invalid_requests, right.invalid_requests)
      ))
      .slice(0, topN),
    noisyScanners: rankedIps
      .filter((row) => Number(row.invalid_pct) >= thresholds.invalidPct && Number(row.total_requests) >= thresholds.minRequestsForRate)
      .sort((left, right) => (
        sortDescending(left.invalid_pct, right.invalid_pct)
        || sortDescending(left.invalid_requests, right.invalid_requests)
      ))
      .slice(0, topN),
    topInvalidPaths,
    hourlyBursts,
    methodMix,
  };
}

function buildTextReport(data, job) {
  const lines = [];
  lines.push(`${job.parameters.email.subjectPrefix} Daily bot and request activity summary`);
  lines.push(`Window: last ${job.parameters.windowHours} hour(s)`);
  lines.push(`Timezone: ${job.schedule.timezone}`);
  lines.push(`Hostnames: ${job.parameters.hostnames.join(', ')}`);
  lines.push('');
  lines.push('Executive summary');
  lines.push(`- Total requests: ${formatNumber(data.overview.total_requests)}`);
  lines.push(`- Valid requests: ${formatNumber(data.overview.valid_requests)}`);
  lines.push(`- Invalid requests: ${formatNumber(data.overview.invalid_requests)}`);
  lines.push(`- Distinct IPs: ${formatNumber(data.overview.distinct_ips)}`);
  lines.push(`- IPs with invalid requests: ${formatNumber(data.overview.ips_with_invalid_requests)}`);
  lines.push('');
  lines.push('Recommended review / block candidates');
  if (data.blockCandidates.length) {
    data.blockCandidates.forEach((row) => {
      lines.push(`- ${row.ip}: bot score ${row.bot_score}, invalid ${formatNumber(row.invalid_requests)}, total ${formatNumber(row.total_requests)}, invalid rate ${formatPct(row.invalid_pct)}`);
    });
  } else {
    lines.push('- No block candidates met the configured thresholds.');
  }
  lines.push('');
  lines.push('Top invalid IPs');
  if (data.topInvalidIps.length) {
    data.topInvalidIps.forEach((row) => {
      lines.push(`- ${row.ip}: invalid ${formatNumber(row.invalid_requests)}, invalid rate ${formatPct(row.invalid_pct)}, invalid paths ${formatNumber(row.distinct_invalid_paths)}`);
    });
  } else {
    lines.push('- No invalid IP activity in the current window.');
  }
  lines.push('');
  lines.push('Top invalid paths');
  if (data.topInvalidPaths.length) {
    data.topInvalidPaths.forEach((row) => {
      lines.push(`- ${row.path}: invalid ${formatNumber(row.invalid_requests)} across ${formatNumber(row.distinct_ips)} IP(s)`);
    });
  } else {
    lines.push('- No invalid paths detected.');
  }
  lines.push('');
  lines.push('Hourly bursts');
  if (data.hourlyBursts.length) {
    data.hourlyBursts.forEach((row) => {
      lines.push(`- ${row.ip}: ${formatNumber(row.requests_in_hour)} request(s) during ${row.hour_bucket}`);
    });
  } else {
    lines.push('- No hourly bursts exceeded the configured threshold.');
  }
  lines.push('');
  lines.push('HTTP method mix');
  if (data.methodMix.length) {
    data.methodMix.forEach((row) => {
      lines.push(`- ${row.method || 'UNKNOWN'}: ${formatNumber(row.count)}`);
    });
  } else {
    lines.push('- No method data returned.');
  }
  lines.push('');
  return lines.join('\n');
}

function buildHtmlReport(data, job) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Daily bot scanning report</title>
  <style>
    body { font-family: Arial, sans-serif; color: #222; line-height: 1.45; margin: 24px; }
    h1, h2 { color: #0f172a; }
    .callout { background: #f8fafc; border-left: 4px solid #64748b; padding: 12px 16px; margin-bottom: 20px; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; margin: 0 0 24px; }
    .summary-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; }
    .summary-card strong { display: block; color: #0f172a; font-size: 20px; margin-bottom: 6px; }
    table { border-collapse: collapse; width: 100%; margin: 10px 0 24px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; font-size: 14px; }
    th { background: #e2e8f0; }
  </style>
</head>
<body>
  <h1>Daily bot and request activity report</h1>
  <div class="callout">
    <strong>Window:</strong> last ${job.parameters.windowHours} hour(s)<br />
    <strong>Timezone:</strong> ${escapeHtml(job.schedule.timezone)}<br />
    <strong>Hostnames:</strong> ${escapeHtml(job.parameters.hostnames.join(', '))}
  </div>
  <h2>Executive summary</h2>
  <div class="summary-grid">
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.total_requests))}</strong>Total requests</div>
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.invalid_requests))}</strong>Invalid requests</div>
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.distinct_ips))}</strong>Distinct IPs</div>
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.blockCandidates.length))}</strong>Review candidates</div>
  </div>
  ${buildTable(
    ['Metric', 'Value'],
    [
      ['Total requests', formatNumber(data.overview.total_requests)],
      ['Valid requests', formatNumber(data.overview.valid_requests)],
      ['Invalid requests', formatNumber(data.overview.invalid_requests)],
      ['Distinct IPs', formatNumber(data.overview.distinct_ips)],
      ['IPs with invalid requests', formatNumber(data.overview.ips_with_invalid_requests)],
    ],
  )}
  <h2>Recommended review / block candidates</h2>
  ${buildTable(
    ['IP', 'Bot score', 'Invalid requests', 'Total requests', 'Invalid %', 'Distinct invalid paths', 'First seen', 'Last seen'],
    data.blockCandidates.map((row) => [
      row.ip,
      String(row.bot_score),
      formatNumber(row.invalid_requests),
      formatNumber(row.total_requests),
      formatPct(row.invalid_pct),
      formatNumber(row.distinct_invalid_paths),
      formatDateTime(row.first_seen, job.schedule.timezone),
      formatDateTime(row.last_seen, job.schedule.timezone),
    ]),
  )}
  <h2>Top invalid IPs</h2>
  ${buildTable(
    ['IP', 'Invalid requests', 'Invalid %', 'Distinct invalid paths', 'Last seen'],
    data.topInvalidIps.map((row) => [
      row.ip,
      formatNumber(row.invalid_requests),
      formatPct(row.invalid_pct),
      formatNumber(row.distinct_invalid_paths),
      formatDateTime(row.last_seen, job.schedule.timezone),
    ]),
  )}
  <h2>Top volume IPs</h2>
  ${buildTable(
    ['IP', 'Total requests', 'Invalid requests', 'Distinct paths', 'Last seen'],
    data.topVolumeIps.map((row) => [
      row.ip,
      formatNumber(row.total_requests),
      formatNumber(row.invalid_requests),
      formatNumber(row.distinct_paths),
      formatDateTime(row.last_seen, job.schedule.timezone),
    ]),
  )}
  <h2>Noisy scanners</h2>
  ${buildTable(
    ['IP', 'Invalid %', 'Invalid requests', 'Total requests', 'Distinct invalid paths'],
    data.noisyScanners.map((row) => [
      row.ip,
      formatPct(row.invalid_pct),
      formatNumber(row.invalid_requests),
      formatNumber(row.total_requests),
      formatNumber(row.distinct_invalid_paths),
    ]),
  )}
  <h2>Top invalid paths</h2>
  ${buildTable(
    ['Path', 'Invalid requests', 'Distinct IPs'],
    data.topInvalidPaths.map((row) => [
      row.path,
      formatNumber(row.invalid_requests),
      formatNumber(row.distinct_ips),
    ]),
  )}
  <h2>Hourly bursts</h2>
  ${buildTable(
    ['IP', 'Hour bucket', 'Requests in hour'],
    data.hourlyBursts.map((row) => [
      row.ip,
      row.hour_bucket,
      formatNumber(row.requests_in_hour),
    ]),
  )}
  <h2>HTTP method mix</h2>
  ${buildTable(
    ['Method', 'Count'],
    data.methodMix.map((row) => [row.method || 'UNKNOWN', formatNumber(row.count)]),
  )}
</body>
</html>
`.trim();
}

async function execute({ job, secrets }) {
  const connection = await createDatabaseConnection(job.parameters.database, secrets.database.password);
  try {
    const data = await collectReportData(connection, job);
    const text = buildTextReport(data, job);
    const html = buildHtmlReport(data, job);
    const emailResult = await deliverEmail({
      emailConfig: job.parameters.email,
      html,
      smtpConfig: job.parameters.smtp,
      smtpPassword: secrets.smtp.password,
      text,
      timezone: job.schedule.timezone,
    });

    return {
      summary: `Security report sent. Total requests ${formatNumber(data.overview.total_requests)}, invalid requests ${formatNumber(data.overview.invalid_requests)}, review candidates ${formatNumber(data.blockCandidates.length)}, message ID ${emailResult.messageId || 'n/a'}.`,
      payload: data,
    };
  } finally {
    await connection.end();
  }
}

module.exports = {
  execute,
};
