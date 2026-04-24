jest.mock('axios', () => ({ get: jest.fn() }));

const axios = require('axios');

describe('github service', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  test('getPullRequests uses GitHub API with default Accept', async () => {
    axios.get.mockResolvedValueOnce({ data: [{ number: 1 }] });

    const service = require('../src/services/github');
    const pulls = await service.getPullRequests('octo', 'repo');

    expect(pulls).toEqual([{ number: 1 }]);
    expect(axios.get).toHaveBeenCalledWith(
      'https://api.github.com/repos/octo/repo/pulls?state=open',
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: 'application/vnd.github.v3+json',
        }),
      }),
    );
  });

  test('getPullRequestDiff throws when PR has no diff_url', async () => {
    axios.get.mockResolvedValueOnce({ data: { id: 1 } });

    const service = require('../src/services/github');
    await expect(service.getPullRequestDiff('o', 'r', 1)).rejects.toThrow('No diff URL found.');
  });

  test('getPullRequestDiff fetches diff text and splits by file', async () => {
    // PR response
    axios.get
      .mockResolvedValueOnce({ data: { diff_url: 'https://example.test/diff' } })
      // diff response
      .mockResolvedValueOnce({ data: 'diff --git a/a.txt b/a.txt\n@@\n+hi\n' });

    const service = require('../src/services/github');
    const result = await service.getPullRequestDiff('o', 'r', 12);

    expect(result.prNumber).toBe(12);
    expect(result.fileDiffs).toBeTruthy();
    expect(typeof result.fileDiffs).toBe('object');
    expect(axios.get).toHaveBeenCalledWith(
      'https://example.test/diff',
      expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'application/vnd.github.v3.diff' }),
        responseType: 'text',
      }),
    );
  });
});
