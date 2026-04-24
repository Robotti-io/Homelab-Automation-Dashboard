jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));

describe('gitlab service: getPipelineStatuses', () => {
  const prevEnv = process.env;

  afterEach(() => {
    process.env = prevEnv;
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('returns in-progress pipelines with branch and job metadata', async () => {
    process.env = { ...prevEnv, GITLAB_ACCESS_TOKEN: 't', GITLAB_API_URL: 'https://gitlab.example/api/v4' };

    jest.resetModules();
    const axios = require('axios');

    axios.get
      .mockResolvedValueOnce({
        data: [
          {
            id: 123,
            name: 'dashboard',
            name_with_namespace: 'platform/dashboard',
            archived: false,
          },
        ],
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: 42,
            ref: 'main',
            status: 'running',
            web_url: 'https://gitlab.example/pipelines/42',
          },
        ],
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: 43,
            ref: 'development',
            status: 'pending',
            web_url: 'https://gitlab.example/pipelines/43',
          },
        ],
      })
      .mockResolvedValueOnce({
        data: [
          { name: 'build', status: 'running' },
          { name: 'test', status: 'success' },
        ],
      })
      .mockResolvedValueOnce({
        data: [
          { name: 'deploy', status: 'pending' },
        ],
      });

    const service = require('../src/services/gitlab');
    const result = await service.getPipelineStatuses();

    expect(result).toEqual([
      {
        project: 'platform/dashboard',
        pipelineId: 42,
        branch: 'main',
        status: 'running',
        webUrl: 'https://gitlab.example/pipelines/42',
        jobs: [
          { name: 'build', status: 'running' },
          { name: 'test', status: 'success' },
        ],
        completion: 50,
      },
      {
        project: 'platform/dashboard',
        pipelineId: 43,
        branch: 'development',
        status: 'pending',
        webUrl: 'https://gitlab.example/pipelines/43',
        jobs: [
          { name: 'deploy', status: 'pending' },
        ],
        completion: 0,
      },
    ]);

    expect(axios.get).toHaveBeenCalledTimes(5);
  });
});
