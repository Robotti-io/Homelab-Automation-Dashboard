import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GitLabPage from './GitLabPage';

function createJsonResponse(payload, ok = true) {
  return {
    ok,
    statusText: ok ? 'OK' : 'Bad Request',
    headers: {
      get: () => 'application/json',
    },
    json: async () => payload,
  };
}

function createDeferred() {
  let resolve;

  const promise = new Promise((nextResolve) => {
    resolve = nextResolve;
  });

  return { promise, resolve };
}

describe('GitLabPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('renders pipeline branch data and independent job status pills', async () => {
    global.fetch = vi.fn((url) => {
      if (url === '/api/gitlab/users') {
        return Promise.resolve(createJsonResponse({ success: true, data: [] }));
      }

      if (url === '/api/gitlab/pipeline-status') {
        return Promise.resolve(
          createJsonResponse({
            success: true,
            data: [
              {
                project: 'platform/dashboard',
                pipelineId: 42,
                branch: 'main',
                status: 'running',
                completion: 50,
                jobs: [
                  { name: 'build-and-package', status: 'running' },
                  { name: 'deploy-production', status: 'pending' },
                ],
                webUrl: 'https://gitlab.example/pipelines/42',
              },
            ],
          })
        );
      }

      throw new Error(`Unhandled request: ${url}`);
    });

    const { container } = render(<GitLabPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Refresh once' }));

    expect(await screen.findByText('platform/dashboard')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Branch' })).toBeTruthy();
    expect(screen.getByText('main')).toBeTruthy();

    const jobRows = container.querySelectorAll('.pipeline-job-row');
    expect(jobRows).toHaveLength(2);
    expect(jobRows[0].querySelector('.pipeline-job-name')?.textContent).toBe('build-and-package');
    expect(jobRows[0].querySelector('.status-pill')?.textContent).toBe('running');
    expect(jobRows[1].querySelector('.pipeline-job-name')?.textContent).toBe('deploy-production');
    expect(jobRows[1].querySelector('.status-pill')?.textContent).toBe('pending');
  });

  test('falls back cleanly when pipeline branch and jobs are missing', async () => {
    global.fetch = vi.fn((url) => {
      if (url === '/api/gitlab/users') {
        return Promise.resolve(createJsonResponse({ success: true, data: [] }));
      }

      if (url === '/api/gitlab/pipeline-status') {
        return Promise.resolve(
          createJsonResponse({
            success: true,
            data: [
              {
                project: 'platform/dashboard',
                pipelineId: 77,
                branch: null,
                status: 'pending',
                completion: null,
                jobs: [],
                webUrl: null,
              },
            ],
          })
        );
      }

      throw new Error(`Unhandled request: ${url}`);
    });

    render(<GitLabPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Refresh once' }));

    expect(await screen.findByText('platform/dashboard')).toBeTruthy();

    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    const cells = within(rows[1]).getAllByRole('cell');

    expect(cells[2].textContent).toBe('-');
    expect(cells[4].textContent).toBe('-');
    expect(cells[5].textContent).toBe('-');
    expect(cells[6].textContent).toBe('-');
  });

  test('refreshes assigned merge requests while keeping current rows visible', async () => {
    const refreshRequest = createDeferred();
    let assignedRequestCount = 0;

    global.fetch = vi.fn((url) => {
      if (url === '/api/gitlab/users') {
        return Promise.resolve(createJsonResponse({ success: true, data: [{ username: 'me', name: 'My User' }] }));
      }

      if (url === '/api/gitlab/assigned-mrs?username=me') {
        assignedRequestCount += 1;

        if (assignedRequestCount === 1) {
          return Promise.resolve(
            createJsonResponse({
              success: true,
              data: [
                {
                  project_id: 1,
                  iid: 7,
                  title: 'Initial MR',
                  project_group: 'platform',
                  project_name: 'dashboard',
                  author: { username: 'author-one' },
                  web_url: 'https://gitlab.example/initial',
                },
              ],
            })
          );
        }

        return refreshRequest.promise;
      }

      throw new Error(`Unhandled request: ${url}`);
    });

    render(<GitLabPage />);

    expect(await screen.findByText('My User')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'View assigned MRs' }));

    expect(await screen.findByText('Initial MR')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh assigned MRs' }));

    expect(global.fetch).toHaveBeenCalledWith('/api/gitlab/assigned-mrs?username=me', expect.anything());
    expect(screen.getByText('Initial MR')).toBeTruthy();
    expect(screen.getByText('Refreshing assigned merge requests while keeping the current results visible.')).toBeTruthy();

    refreshRequest.resolve(
      createJsonResponse({
        success: true,
        data: [
          {
            project_id: 1,
            iid: 7,
            title: 'Updated MR',
            project_group: 'platform',
            project_name: 'dashboard',
            author: { username: 'author-one' },
            web_url: 'https://gitlab.example/updated',
          },
        ],
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Updated MR')).toBeTruthy();
    });

    expect(screen.queryByText('Initial MR')).toBeNull();
    expect(assignedRequestCount).toBe(2);
  });

  test('keeps existing assigned merge request rows when refresh fails', async () => {
    let assignedRequestCount = 0;

    global.fetch = vi.fn((url) => {
      if (url === '/api/gitlab/users') {
        return Promise.resolve(createJsonResponse({ success: true, data: [{ username: 'me', name: 'My User' }] }));
      }

      if (url === '/api/gitlab/assigned-mrs?username=me') {
        assignedRequestCount += 1;

        if (assignedRequestCount === 1) {
          return Promise.resolve(
            createJsonResponse({
              success: true,
              data: [
                {
                  project_id: 1,
                  iid: 7,
                  title: 'Stable MR',
                  project_group: 'platform',
                  project_name: 'dashboard',
                  author: { username: 'author-one' },
                  web_url: 'https://gitlab.example/stable',
                },
              ],
            })
          );
        }

        return Promise.resolve(createJsonResponse({ error: 'GitLab refresh failed' }, false));
      }

      throw new Error(`Unhandled request: ${url}`);
    });

    render(<GitLabPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'View assigned MRs' }));

    expect(await screen.findByText('Stable MR')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh assigned MRs' }));

    await waitFor(() => {
      expect(screen.getByText('GitLab refresh failed')).toBeTruthy();
    });

    expect(screen.getByText('Stable MR')).toBeTruthy();
    expect(assignedRequestCount).toBe(2);
  });
});