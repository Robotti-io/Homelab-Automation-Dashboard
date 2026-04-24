jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));

describe('gitlab service: getMergeRequestDiff', () => {
  const prevEnv = process.env;

  afterEach(() => {
    process.env = prevEnv;
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('throws when projectId/mrIid missing', async () => {
    process.env = { ...prevEnv, GITLAB_ACCESS_TOKEN: 't', GITLAB_API_URL: 'https://gitlab.example/api/v4' };
    jest.resetModules();
    const service = require('../src/services/gitlab');

    await expect(service.getMergeRequestDiff('', '1')).rejects.toThrow('Missing projectId');
    await expect(service.getMergeRequestDiff('1', '')).rejects.toThrow('Missing mrIid');
  });

  test('fetches /changes and returns per-file unified diffs', async () => {
    process.env = { ...prevEnv, GITLAB_ACCESS_TOKEN: 't', GITLAB_API_URL: 'https://gitlab.example/api/v4' };

    jest.resetModules();
    const axios = require('axios');

    axios.get.mockResolvedValueOnce({
      data: {
        changes: [
          {
            old_path: 'a.txt',
            new_path: 'a.txt',
            diff: '@@ -1 +1 @@\n-a\n+b',
          },
          {
            old_path: 'old.md',
            new_path: 'new.md',
            diff: '@@ -1 +1 @@\n-old\n+new',
          },
        ],
      },
    });

    const service = require('../src/services/gitlab');
    const result = await service.getMergeRequestDiff(123, 7);

    expect(axios.get).toHaveBeenCalledWith(
      'https://gitlab.example/api/v4/projects/123/merge_requests/7/changes',
      expect.objectContaining({
        headers: expect.objectContaining({ 'Private-Token': 't' }),
      }),
    );

    expect(result).toEqual(
      expect.objectContaining({
        projectId: 123,
        mrIid: 7,
        fileDiffs: expect.any(Object),
      }),
    );

    expect(result.fileDiffs).toHaveProperty(['a.txt']);
    expect(result.fileDiffs['a.txt']).toContain('diff --git a/a.txt b/a.txt');
    expect(result.fileDiffs).toHaveProperty(['new.md']);
    expect(result.fileDiffs['new.md']).toContain('diff --git a/old.md b/new.md');
  });
});
