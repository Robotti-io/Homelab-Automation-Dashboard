const {
  buildTable,
  createDatabaseConnection,
  deliverEmail,
  escapeHtml,
  formatDateTime,
  formatDecimal,
  formatNumber,
  formatPct,
  timedQuery,
} = require('./reportShared');

const MAX_TOP_N = 50;

function normalizeTopN(value) {
  return Math.max(1, Math.min(Number(value || 0), MAX_TOP_N));
}

async function collectAnalyticsReportData(connection, job) {
  const lookbackDays = job.parameters.lookbackDays;
  const topN = normalizeTopN(job.parameters.topN);

  const [toolRollups, dailyToolActivity, queryKindMix, zeroResultUsage, topArticles, articleFunnels, topTags, structuredFilters, repeatedQueries, refreshHealth, recentRefreshFailures, errorRollups] = await Promise.all([
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'tool rollups',
      sql: `
      SELECT tool_name, invocation_count, error_count, ROUND(total_duration_ms / NULLIF(invocation_count, 0), 2) AS avg_duration_ms, last_seen_at
      FROM analytics.analytics_tool_rollups
      ORDER BY invocation_count DESC, tool_name ASC
      LIMIT ${topN}
    `,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'daily tool activity',
      sql: `
      SELECT DATE(created_at) AS activity_date, tool_name, COUNT(*) AS invocation_events, ROUND(AVG(duration_ms), 2) AS avg_duration_ms, ROUND(AVG(result_set_size), 2) AS avg_result_set_size
      FROM analytics.analytics_events
      WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY
      GROUP BY DATE(created_at), tool_name
      ORDER BY activity_date DESC, invocation_events DESC, tool_name ASC
      LIMIT ${topN}
    `,
      params: [lookbackDays],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'query kind mix',
      sql: `
      SELECT query_kind, COUNT(*) AS invocation_events, ROUND(AVG(result_set_size), 2) AS avg_result_set_size, ROUND(AVG(duration_ms), 2) AS avg_duration_ms
      FROM analytics.analytics_events
      WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY
      GROUP BY query_kind
      ORDER BY invocation_events DESC, query_kind ASC
    `,
      params: [lookbackDays],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'zero result usage',
      sql: `
      SELECT zero_results.tool_name, zero_results.zero_result_invocations, ROUND(100 * zero_results.zero_result_invocations / NULLIF(totals.total_zero_result_invocations, 0), 2) AS pct_of_all_zero_result_invocations
      FROM (
        SELECT tool_name, COUNT(*) AS zero_result_invocations
        FROM analytics.analytics_events
        WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY AND COALESCE(result_set_size, 0) = 0
        GROUP BY tool_name
      ) AS zero_results
      CROSS JOIN (
        SELECT COUNT(*) AS total_zero_result_invocations
        FROM analytics.analytics_events
        WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY AND COALESCE(result_set_size, 0) = 0
      ) AS totals
      ORDER BY zero_result_invocations DESC, tool_name ASC
      LIMIT ${topN}
    `,
      params: [lookbackDays, lookbackDays],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'top articles',
      sql: `
      SELECT article_url, impressions, detail_views, outbound_clicks, ROUND(100 * detail_views / NULLIF(impressions, 0), 2) AS detail_view_rate_pct, ROUND(100 * outbound_clicks / NULLIF(impressions, 0), 2) AS outbound_click_rate_pct, updated_at
      FROM analytics.analytics_article_rollups
      ORDER BY outbound_clicks DESC, detail_views DESC, impressions DESC
      LIMIT ${topN}
    `,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'article funnels',
      sql: `
      SELECT article_url, SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END) AS impressions, SUM(CASE WHEN event_type = 'detail_view' THEN 1 ELSE 0 END) AS detail_views, SUM(CASE WHEN event_type = 'outbound_click' THEN 1 ELSE 0 END) AS outbound_clicks,
        ROUND(100 * SUM(CASE WHEN event_type = 'detail_view' THEN 1 ELSE 0 END) / NULLIF(SUM(CASE WHEN event_type = 'impression' THEN 1 ELSE 0 END), 0), 2) AS detail_from_impression_pct,
        ROUND(100 * SUM(CASE WHEN event_type = 'outbound_click' THEN 1 ELSE 0 END) / NULLIF(SUM(CASE WHEN event_type = 'detail_view' THEN 1 ELSE 0 END), 0), 2) AS outbound_from_detail_pct
      FROM analytics.analytics_events
      WHERE created_at >= NOW() - INTERVAL ? DAY AND article_url IS NOT NULL
      GROUP BY article_url
      HAVING impressions > 0
      ORDER BY outbound_clicks DESC, detail_views DESC, impressions DESC
      LIMIT ${topN}
    `,
      params: [lookbackDays],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'top tags',
      sql: `
      SELECT tag_key, invocation_count, last_seen_at
      FROM analytics.analytics_tag_rollups
      ORDER BY invocation_count DESC, last_seen_at DESC
      LIMIT ${topN}
    `,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'structured filters',
      sql: `
      SELECT filter_name, filter_value, COUNT(*) AS invocation_events
      FROM (
        SELECT 'audience' AS filter_name, JSON_UNQUOTE(JSON_EXTRACT(tag_context, '$.audience')) AS filter_value FROM analytics.analytics_events WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY
        UNION ALL
        SELECT 'type' AS filter_name, JSON_UNQUOTE(JSON_EXTRACT(tag_context, '$.type')) AS filter_value FROM analytics.analytics_events WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY
        UNION ALL
        SELECT 'focus' AS filter_name, JSON_UNQUOTE(JSON_EXTRACT(tag_context, '$.focus')) AS filter_value FROM analytics.analytics_events WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY
        UNION ALL
        SELECT 'stage' AS filter_name, JSON_UNQUOTE(JSON_EXTRACT(tag_context, '$.stage')) AS filter_value FROM analytics.analytics_events WHERE event_type = 'tool_invocation' AND created_at >= NOW() - INTERVAL ? DAY
      ) AS extracted_filters
      WHERE filter_value IS NOT NULL AND filter_value <> '' AND filter_value <> 'null'
      GROUP BY filter_name, filter_value
      ORDER BY invocation_events DESC, filter_name ASC, filter_value ASC
      LIMIT ${topN}
    `,
      params: [lookbackDays, lookbackDays, lookbackDays, lookbackDays],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'repeated queries',
      sql: `
      SELECT query_hash, query_kind, invocation_count, last_seen_at
      FROM analytics.analytics_query_rollups
      ORDER BY invocation_count DESC, last_seen_at DESC
      LIMIT ${topN}
    `,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'refresh health',
      sql: `
      SELECT status, COUNT(*) AS run_count, ROUND(AVG(duration_ms), 2) AS avg_duration_ms, MIN(article_count) AS min_article_count, ROUND(AVG(article_count), 2) AS avg_article_count, MAX(article_count) AS max_article_count, MAX(completed_at) AS last_completed_at
      FROM analytics.analytics_refresh_runs
      WHERE completed_at >= NOW() - INTERVAL ? DAY
      GROUP BY status
      ORDER BY run_count DESC, status ASC
    `,
      params: [lookbackDays],
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'recent refresh failures',
      sql: `
      SELECT run_id, status, error_category, article_count, duration_ms, started_at, completed_at
      FROM analytics.analytics_refresh_runs
      WHERE status <> 'success'
      ORDER BY completed_at DESC
      LIMIT ${topN}
    `,
    }),
    timedQuery({
      connection,
      jobId: job.jobId,
      label: 'error rollups',
      sql: `
      SELECT error_category, error_count, last_seen_at
      FROM analytics.analytics_error_rollups
      ORDER BY error_count DESC, last_seen_at DESC
      LIMIT ${topN}
    `,
    }),
  ]);

  return {
    overview: {
      tool_count: toolRollups.length,
      total_invocations: toolRollups.reduce((sum, row) => sum + Number(row.invocation_count || 0), 0),
      total_errors: toolRollups.reduce((sum, row) => sum + Number(row.error_count || 0), 0),
      zero_result_tools: zeroResultUsage.length,
      total_refresh_runs: refreshHealth.reduce((sum, row) => sum + Number(row.run_count || 0), 0),
      successful_refresh_runs: refreshHealth.filter((row) => row.status === 'success').reduce((sum, row) => sum + Number(row.run_count || 0), 0),
    },
    toolRollups,
    dailyToolActivity,
    queryKindMix,
    zeroResultUsage,
    topArticles,
    articleFunnels,
    topTags,
    structuredFilters,
    repeatedQueries,
    refreshHealth,
    recentRefreshFailures,
    errorRollups,
  };
}

function buildTextReport(data, job) {
  const lines = [];
  lines.push(`${job.parameters.email.subjectPrefix} Daily app analytics summary`);
  lines.push(`Lookback: last ${job.parameters.lookbackDays} day(s)`);
  lines.push(`Timezone: ${job.schedule.timezone}`);
  lines.push(`Database: ${job.parameters.database.name} on ${job.parameters.database.host}`);
  lines.push('');
  lines.push('Executive summary');
  lines.push(`- Tool rollups tracked: ${formatNumber(data.overview.tool_count)}`);
  lines.push(`- Total tool invocations in rollups: ${formatNumber(data.overview.total_invocations)}`);
  lines.push(`- Total tool errors in rollups: ${formatNumber(data.overview.total_errors)}`);
  lines.push(`- Tools with zero-result activity: ${formatNumber(data.overview.zero_result_tools)}`);
  lines.push(`- Refresh runs in window: ${formatNumber(data.overview.total_refresh_runs)}`);
  lines.push(`- Successful refresh runs: ${formatNumber(data.overview.successful_refresh_runs)}`);
  lines.push('');
  lines.push('Tool usage and latency');
  if (data.toolRollups.length) {
    data.toolRollups.forEach((row) => {
      lines.push(`- ${row.tool_name}: ${formatNumber(row.invocation_count)} invocation(s), ${formatNumber(row.error_count)} error(s), avg ${formatDecimal(row.avg_duration_ms)} ms`);
    });
  } else {
    lines.push('- No tool rollup rows returned.');
  }
  lines.push('');
  lines.push('Article funnel leaders');
  if (data.articleFunnels.length) {
    data.articleFunnels.forEach((row) => {
      lines.push(`- ${row.article_url}: ${formatNumber(row.impressions)} impressions, ${formatNumber(row.detail_views)} detail views, ${formatNumber(row.outbound_clicks)} outbound clicks`);
    });
  } else {
    lines.push('- No article funnel activity returned.');
  }
  lines.push('');
  lines.push('Recent refresh failures');
  if (data.recentRefreshFailures.length) {
    data.recentRefreshFailures.forEach((row) => {
      lines.push(`- ${row.run_id}: ${row.status} (${row.error_category || 'uncategorized'}) completed ${formatDateTime(row.completed_at, job.schedule.timezone)}`);
    });
  } else {
    lines.push('- No recent refresh failures.');
  }
  return lines.join('\n');
}

function buildHtmlReport(data, job) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Daily analytics report</title>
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
  <h1>Daily app analytics report</h1>
  <div class="callout">
    <strong>Lookback:</strong> last ${job.parameters.lookbackDays} day(s)<br />
    <strong>Timezone:</strong> ${escapeHtml(job.schedule.timezone)}<br />
    <strong>Database:</strong> ${escapeHtml(job.parameters.database.name)} on ${escapeHtml(job.parameters.database.host)}
  </div>
  <h2>Executive summary</h2>
  <div class="summary-grid">
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.total_invocations))}</strong>Total tool invocations</div>
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.total_errors))}</strong>Total tool errors</div>
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.total_refresh_runs))}</strong>Refresh runs</div>
    <div class="summary-card"><strong>${escapeHtml(formatNumber(data.overview.zero_result_tools))}</strong>Zero-result tools</div>
  </div>
  ${buildTable(
    ['Metric', 'Value'],
    [
      ['Tool rollups tracked', formatNumber(data.overview.tool_count)],
      ['Total tool invocations in rollups', formatNumber(data.overview.total_invocations)],
      ['Total tool errors in rollups', formatNumber(data.overview.total_errors)],
      ['Tools with zero-result activity', formatNumber(data.overview.zero_result_tools)],
      ['Refresh runs in window', formatNumber(data.overview.total_refresh_runs)],
      ['Successful refresh runs', formatNumber(data.overview.successful_refresh_runs)],
    ],
  )}
  <h2>Tool usage and latency</h2>
  ${buildTable(
    ['Tool', 'Invocations', 'Errors', 'Avg duration (ms)', 'Last seen'],
    data.toolRollups.map((row) => [row.tool_name, formatNumber(row.invocation_count), formatNumber(row.error_count), formatDecimal(row.avg_duration_ms), formatDateTime(row.last_seen_at, job.schedule.timezone)]),
  )}
  <h2>Daily tool activity</h2>
  ${buildTable(
    ['Date', 'Tool', 'Invocation events', 'Avg duration (ms)', 'Avg result set size'],
    data.dailyToolActivity.map((row) => [
      row.activity_date,
      row.tool_name,
      formatNumber(row.invocation_events),
      formatDecimal(row.avg_duration_ms),
      formatDecimal(row.avg_result_set_size),
    ]),
  )}
  <h2>Query kind mix</h2>
  ${buildTable(
    ['Query kind', 'Invocation events', 'Avg result set size', 'Avg duration (ms)'],
    data.queryKindMix.map((row) => [
      row.query_kind || 'unknown',
      formatNumber(row.invocation_events),
      formatDecimal(row.avg_result_set_size),
      formatDecimal(row.avg_duration_ms),
    ]),
  )}
  <h2>Zero-result usage</h2>
  ${buildTable(
    ['Tool', 'Zero-result invocations', '% of all zero-result invocations'],
    data.zeroResultUsage.map((row) => [
      row.tool_name,
      formatNumber(row.zero_result_invocations),
      formatPct(row.pct_of_all_zero_result_invocations),
    ]),
  )}
  <h2>Top articles</h2>
  ${buildTable(
    ['Article', 'Impressions', 'Detail views', 'Outbound clicks', 'Detail view rate', 'Outbound click rate', 'Updated'],
    data.topArticles.map((row) => [
      row.article_url,
      formatNumber(row.impressions),
      formatNumber(row.detail_views),
      formatNumber(row.outbound_clicks),
      formatPct(row.detail_view_rate_pct),
      formatPct(row.outbound_click_rate_pct),
      formatDateTime(row.updated_at, job.schedule.timezone),
    ]),
  )}
  <h2>Article funnels</h2>
  ${buildTable(
    ['Article', 'Impressions', 'Detail views', 'Outbound clicks', 'Detail from impression', 'Outbound from detail'],
    data.articleFunnels.map((row) => [
      row.article_url,
      formatNumber(row.impressions),
      formatNumber(row.detail_views),
      formatNumber(row.outbound_clicks),
      formatPct(row.detail_from_impression_pct),
      formatPct(row.outbound_from_detail_pct),
    ]),
  )}
  <h2>Top tags</h2>
  ${buildTable(
    ['Tag', 'Invocations', 'Last seen'],
    data.topTags.map((row) => [
      row.tag_key,
      formatNumber(row.invocation_count),
      formatDateTime(row.last_seen_at, job.schedule.timezone),
    ]),
  )}
  <h2>Structured filters</h2>
  ${buildTable(
    ['Filter', 'Value', 'Invocation events'],
    data.structuredFilters.map((row) => [
      row.filter_name,
      row.filter_value,
      formatNumber(row.invocation_events),
    ]),
  )}
  <h2>Repeated queries</h2>
  ${buildTable(
    ['Query hash', 'Query kind', 'Invocations', 'Last seen'],
    data.repeatedQueries.map((row) => [
      row.query_hash,
      row.query_kind || 'unknown',
      formatNumber(row.invocation_count),
      formatDateTime(row.last_seen_at, job.schedule.timezone),
    ]),
  )}
  <h2>Refresh health</h2>
  ${buildTable(
    ['Status', 'Run count', 'Avg duration (ms)', 'Min article count', 'Avg article count', 'Max article count', 'Last completed'],
    data.refreshHealth.map((row) => [
      row.status,
      formatNumber(row.run_count),
      formatDecimal(row.avg_duration_ms),
      formatNumber(row.min_article_count),
      formatDecimal(row.avg_article_count),
      formatNumber(row.max_article_count),
      formatDateTime(row.last_completed_at, job.schedule.timezone),
    ]),
  )}
  <h2>Recent refresh failures</h2>
  ${buildTable(
    ['Run ID', 'Status', 'Error category', 'Article count', 'Duration (ms)', 'Started', 'Completed'],
    data.recentRefreshFailures.map((row) => [
      row.run_id,
      row.status,
      row.error_category || 'uncategorized',
      formatNumber(row.article_count),
      formatNumber(row.duration_ms),
      formatDateTime(row.started_at, job.schedule.timezone),
      formatDateTime(row.completed_at, job.schedule.timezone),
    ]),
  )}
  <h2>Error rollups</h2>
  ${buildTable(
    ['Error category', 'Count', 'Last seen'],
    data.errorRollups.map((row) => [
      row.error_category || 'uncategorized',
      formatNumber(row.error_count),
      formatDateTime(row.last_seen_at, job.schedule.timezone),
    ]),
  )}
</body>
</html>
`.trim();
}

async function execute({ job, secrets }) {
  const connection = await createDatabaseConnection(job.parameters.database, secrets.database.password);
  try {
    const data = await collectAnalyticsReportData(connection, job);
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
      summary: `Analytics report sent. Tool invocations ${formatNumber(data.overview.total_invocations)}, refresh runs ${formatNumber(data.overview.total_refresh_runs)}, message ID ${emailResult.messageId || 'n/a'}.`,
      payload: data,
    };
  } finally {
    await connection.end();
  }
}

module.exports = {
  execute,
};
