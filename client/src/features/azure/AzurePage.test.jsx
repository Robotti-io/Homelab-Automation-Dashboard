import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AzurePage from './AzurePage';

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

describe('AzurePage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('lazy-loads, refreshes Azure inventory sections independently, and surfaces per-section errors', async () => {
    const user = userEvent.setup();
    let resourceGroupRequestCount = 0;

    global.fetch = vi.fn((url) => {
      if (url === '/api/azure/inventory/resource-groups') {
        resourceGroupRequestCount += 1;

        return Promise.resolve(
          createJsonResponse({
            success: true,
            data: {
              category: 'resourceGroups',
              totalCount: 1,
              resources: [
                {
                  id: '/subscriptions/sub/resourceGroups/rg-one',
                  name: resourceGroupRequestCount === 1 ? 'rg-one' : 'rg-two',
                  resourceType: 'Microsoft.Resources/resourceGroups',
                  resourceGroup: resourceGroupRequestCount === 1 ? 'rg-one' : 'rg-two',
                  location: resourceGroupRequestCount === 1 ? 'eastus' : 'westus',
                  subscriptionId: 'sub',
                  kind: '',
                  tags: { env: resourceGroupRequestCount === 1 ? 'prod' : 'stage' },
                  portalUrl: `https://portal.azure.com/#@/resource/subscriptions/sub/resourceGroups/${resourceGroupRequestCount === 1 ? 'rg-one' : 'rg-two'}`,
                },
              ],
            },
          })
        );
      }

      if (url === '/api/azure/inventory/function-apps') {
        return Promise.resolve(createJsonResponse({ error: 'Azure Functions inventory failed' }, false));
      }

      throw new Error(`Unhandled request: ${url}`);
    });

    render(<AzurePage />);

    expect(global.fetch).not.toHaveBeenCalled();

    const resourceGroupsSection = screen.getByText('Azure Resource Groups').closest('section');
    await user.click(within(resourceGroupsSection).getByRole('button', { name: /expand/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/azure/inventory/resource-groups', expect.anything());
    });

    expect(await within(resourceGroupsSection).findByText('Loaded 1 resources.')).toBeTruthy();
    expect(within(resourceGroupsSection).getByText('rg-one')).toBeTruthy();
    expect(within(resourceGroupsSection).getByText('eastus')).toBeTruthy();

    await user.click(within(resourceGroupsSection).getByRole('button', { name: /refresh azure resource groups/i }));

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    expect(await within(resourceGroupsSection).findByText('rg-two')).toBeTruthy();
    expect(within(resourceGroupsSection).queryByText('rg-one')).toBeNull();
    expect(within(resourceGroupsSection).getByText('westus')).toBeTruthy();

    const functionAppsSection = screen.getByText('Azure Function Apps').closest('section');
    await user.click(within(functionAppsSection).getByRole('button', { name: /expand/i }));

    expect(await within(functionAppsSection).findByText('Azure Functions inventory failed')).toBeTruthy();
    expect(within(resourceGroupsSection).getByText('rg-two')).toBeTruthy();
  });
});