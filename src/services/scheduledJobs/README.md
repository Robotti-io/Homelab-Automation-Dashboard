# Scheduled Jobs

The built-in scheduled report jobs return a concise `summary` string for run history plus a structured `payload` object during execution.

`security-report` payload sections:

- `overview`
- `blockCandidates`
- `topInvalidIps`
- `topVolumeIps`
- `noisyScanners`
- `topInvalidPaths`
- `hourlyBursts`
- `methodMix`

`analytics-report` payload sections:

- `overview`
- `toolRollups`
- `dailyToolActivity`
- `queryKindMix`
- `zeroResultUsage`
- `topArticles`
- `articleFunnels`
- `topTags`
- `structuredFilters`
- `repeatedQueries`
- `refreshHealth`
- `recentRefreshFailures`
- `errorRollups`

Run records continue to persist only the short `summary` and any `errorMessage`. Secrets remain write-only and are exposed to the UI only as configured-state metadata derived from each job's secret schema.
