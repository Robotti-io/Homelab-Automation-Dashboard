import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import M365Page from './M365Page';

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

describe('M365Page', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('lazy-loads, refreshes, and isolates M365 inventory section failures', async () => {
    const user = userEvent.setup();
    let usersRequestCount = 0;

    global.fetch = vi.fn((url) => {
      if (url === '/api/m365/users') {
        usersRequestCount += 1;

        return Promise.resolve(
          createJsonResponse({
            success: true,
            data: {
              category: 'users',
              totalCount: 1,
              resources: [
                {
                  id: 'user-1',
                  displayName: usersRequestCount === 1 ? 'Alpha User' : 'Bravo User',
                  userPrincipalName: usersRequestCount === 1 ? 'alpha@example.com' : 'bravo@example.com',
                  mail: usersRequestCount === 1 ? 'alpha@example.com' : 'bravo@example.com',
                  userType: 'Member',
                  accountEnabled: usersRequestCount === 1,
                  onPremisesSyncEnabled: false,
                  assignedLicenseCount: usersRequestCount,
                },
              ],
            },
          })
        );
      }

      if (url === '/api/m365/shared-mailboxes') {
        return Promise.resolve(createJsonResponse({ error: 'Mailbox discovery failed' }, false));
      }

      throw new Error(`Unhandled request: ${url}`);
    });

    render(<M365Page />);

    expect(global.fetch).not.toHaveBeenCalled();

    const usersSection = screen.getByText('M365 Users').closest('section');
    await user.click(within(usersSection).getByRole('button', { name: /expand/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/m365/users', expect.anything());
    });

    expect(await within(usersSection).findByText('Loaded 1 records.')).toBeTruthy();
    expect(within(usersSection).getByText('Alpha User')).toBeTruthy();
    expect(within(usersSection).getAllByText('alpha@example.com')).toHaveLength(2);

    await user.click(within(usersSection).getByRole('button', { name: /refresh m365 users/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    expect(await within(usersSection).findByText('Bravo User')).toBeTruthy();
    expect(within(usersSection).queryByText('Alpha User')).toBeNull();

    const sharedMailboxesSection = screen.getByText('M365 Shared Mailboxes').closest('section');
    await user.click(within(sharedMailboxesSection).getByRole('button', { name: /expand/i }));

    expect(await within(sharedMailboxesSection).findByText('Mailbox discovery failed')).toBeTruthy();
    expect(within(usersSection).getByText('Bravo User')).toBeTruthy();
  });
});