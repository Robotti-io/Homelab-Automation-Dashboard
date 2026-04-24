describe('analytics report job', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('returns a structured payload and summary and sends a detailed email', async () => {
    const connection = {
      end: jest.fn().mockResolvedValue(undefined),
    };
    const deliverEmail = jest.fn().mockResolvedValue({ messageId: 'analytics-message-id' });
    const createDatabaseConnection = jest.fn().mockResolvedValue(connection);
    const timedQuery = jest.fn()
      .mockResolvedValueOnce([
        { tool_name: 'searchArticles', invocation_count: 80, error_count: 2, avg_duration_ms: 120.45, last_seen_at: '2026-04-24T09:00:00.000Z' },
        { tool_name: 'getArticleDetail', invocation_count: 40, error_count: 1, avg_duration_ms: 95.12, last_seen_at: '2026-04-24T08:30:00.000Z' },
      ])
      .mockResolvedValueOnce([
        { activity_date: '2026-04-24', tool_name: 'searchArticles', invocation_events: 20, avg_duration_ms: 100.5, avg_result_set_size: 4.5 },
      ])
      .mockResolvedValueOnce([
        { query_kind: 'keyword', invocation_events: 50, avg_result_set_size: 3.2, avg_duration_ms: 88.4 },
      ])
      .mockResolvedValueOnce([
        { tool_name: 'searchArticles', zero_result_invocations: 8, pct_of_all_zero_result_invocations: 66.67 },
      ])
      .mockResolvedValueOnce([
        { article_url: 'https://example.com/article-1', impressions: 400, detail_views: 200, outbound_clicks: 75, detail_view_rate_pct: 50, outbound_click_rate_pct: 18.75, updated_at: '2026-04-24T07:00:00.000Z' },
      ])
      .mockResolvedValueOnce([
        { article_url: 'https://example.com/article-1', impressions: 400, detail_views: 200, outbound_clicks: 75, detail_from_impression_pct: 50, outbound_from_detail_pct: 37.5 },
      ])
      .mockResolvedValueOnce([
        { tag_key: 'focus:security', invocation_count: 30, last_seen_at: '2026-04-24T06:00:00.000Z' },
      ])
      .mockResolvedValueOnce([
        { filter_name: 'audience', filter_value: 'operators', invocation_events: 18 },
      ])
      .mockResolvedValueOnce([
        { query_hash: 'abc123', query_kind: 'keyword', invocation_count: 14, last_seen_at: '2026-04-24T05:00:00.000Z' },
      ])
      .mockResolvedValueOnce([
        { status: 'success', run_count: 12, avg_duration_ms: 1500.2, min_article_count: 20, avg_article_count: 35.5, max_article_count: 42, last_completed_at: '2026-04-24T04:00:00.000Z' },
        { status: 'failed', run_count: 2, avg_duration_ms: 1800, min_article_count: 0, avg_article_count: 5, max_article_count: 10, last_completed_at: '2026-04-24T03:00:00.000Z' },
      ])
      .mockResolvedValueOnce([
        { run_id: 'run-9', status: 'failed', error_category: 'timeout', article_count: 0, duration_ms: 2400, started_at: '2026-04-24T02:00:00.000Z', completed_at: '2026-04-24T02:40:00.000Z' },
      ])
      .mockResolvedValueOnce([
        { error_category: 'timeout', error_count: 3, last_seen_at: '2026-04-24T02:40:00.000Z' },
      ]);

    jest.doMock('../src/services/scheduledJobs/jobs/reportShared', () => {
      const actual = jest.requireActual('../src/services/scheduledJobs/jobs/reportShared');
      return {
        ...actual,
        createDatabaseConnection,
        deliverEmail,
        timedQuery,
      };
    });

    const analyticsReport = require('../src/services/scheduledJobs/jobs/analyticsReport');

    const result = await analyticsReport.execute({
      job: {
        jobId: 'analytics-report',
        schedule: { timezone: 'America/New_York' },
        parameters: {
          lookbackDays: 30,
          topN: 10,
          email: {
            from: 'ops@example.com',
            to: ['team@example.com'],
            subjectPrefix: '[Analytics Report]',
          },
          database: {
            host: '127.0.0.1',
            port: 3306,
            user: 'reporter',
            name: 'analytics',
          },
          smtp: {
            host: 'smtp.example.com',
            port: 587,
            secure: false,
            user: 'mailer',
            requireTls: true,
          },
        },
      },
      secrets: {
        database: { password: 'db-secret' },
        smtp: { password: 'smtp-secret' },
      },
    });

    expect(createDatabaseConnection).toHaveBeenCalledWith(expect.objectContaining({ name: 'analytics' }), 'db-secret');
    expect(result.summary).toContain('Analytics report sent.');
    expect(result.payload).toEqual(expect.objectContaining({
      overview: expect.objectContaining({
        tool_count: 2,
        total_invocations: 120,
        total_errors: 3,
        zero_result_tools: 1,
        total_refresh_runs: 14,
        successful_refresh_runs: 12,
      }),
      toolRollups: expect.arrayContaining([
        expect.objectContaining({ tool_name: 'searchArticles' }),
      ]),
      dailyToolActivity: expect.arrayContaining([
        expect.objectContaining({ activity_date: '2026-04-24' }),
      ]),
      refreshHealth: expect.arrayContaining([
        expect.objectContaining({ status: 'success' }),
      ]),
      recentRefreshFailures: expect.arrayContaining([
        expect.objectContaining({ run_id: 'run-9' }),
      ]),
      errorRollups: expect.arrayContaining([
        expect.objectContaining({ error_category: 'timeout' }),
      ]),
    }));
    expect(deliverEmail).toHaveBeenCalledWith(expect.objectContaining({
      text: expect.stringContaining('Article funnel leaders'),
      html: expect.stringContaining('Error rollups'),
      timezone: 'America/New_York',
    }));
    expect(connection.end).toHaveBeenCalledTimes(1);
  });
});
