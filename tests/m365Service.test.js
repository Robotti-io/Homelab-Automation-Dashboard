jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
}));

const axios = require('axios');

describe('m365 service', () => {
  const previousEnv = process.env;

  afterEach(() => {
    process.env = previousEnv;
    jest.clearAllMocks();
  });

  test('getUsers throws when required credentials are missing', async () => {
    process.env = {};
    const service = require('../src/services/m365');

    await expect(service.getUsers()).rejects.toThrow('Microsoft 365 credentials must be set');
  });

  test('getUsers acquires a token, follows pagination, and normalizes users', async () => {
    process.env = {
      M365_TENANT_ID: 'tenant-id',
      M365_CLIENT_ID: 'client-id',
      M365_CLIENT_SECRET: 'client-secret',
    };

    axios.post.mockResolvedValueOnce({ data: { access_token: 'graph-token' } });
    axios.get
      .mockResolvedValueOnce({
        data: {
          value: [
            {
              id: 'user-2',
              displayName: 'Zulu User',
              userPrincipalName: 'zulu@example.com',
              mail: 'zulu@example.com',
              userType: 'Member',
              accountEnabled: true,
              onPremisesSyncEnabled: false,
              assignedLicenses: [],
              createdDateTime: '2025-01-02T00:00:00Z',
            },
          ],
          '@odata.nextLink': 'https://graph.microsoft.com/v1.0/users?$skiptoken=next',
        },
      })
      .mockResolvedValueOnce({
        data: {
          value: [
            {
              id: 'user-1',
              displayName: 'Alpha User',
              userPrincipalName: 'alpha@example.com',
              mail: 'alpha@example.com',
              userType: 'Member',
              accountEnabled: false,
              onPremisesSyncEnabled: true,
              assignedLicenses: [{ skuId: 'sku-1' }],
              createdDateTime: '2025-01-01T00:00:00Z',
            },
          ],
        },
      });

    const service = require('../src/services/m365');
    const result = await service.getUsers();

    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(result.category).toBe('users');
    expect(result.totalCount).toBe(2);
    expect(result.resources).toEqual([
      {
        id: 'user-1',
        displayName: 'Alpha User',
        userPrincipalName: 'alpha@example.com',
        mail: 'alpha@example.com',
        userType: 'Member',
        accountEnabled: false,
        onPremisesSyncEnabled: true,
        assignedLicenseCount: 1,
        createdDateTime: '2025-01-01T00:00:00Z',
      },
      {
        id: 'user-2',
        displayName: 'Zulu User',
        userPrincipalName: 'zulu@example.com',
        mail: 'zulu@example.com',
        userType: 'Member',
        accountEnabled: true,
        onPremisesSyncEnabled: false,
        assignedLicenseCount: 0,
        createdDateTime: '2025-01-02T00:00:00Z',
      },
    ]);
  });

  test('getLicenses normalizes subscribed sku counts and enriches friendly names from the sku catalog', async () => {
    process.env = {
      AZURE_TENANT_ID: 'tenant-id',
      AZURE_CLIENT_ID: 'client-id',
      AZURE_CLIENT_SECRET: 'client-secret',
    };

    axios.post.mockResolvedValueOnce({ data: { access_token: 'graph-token' } });
    axios.get.mockResolvedValueOnce({
      data: {
        value: [
          {
            id: 'sku-row-1',
            skuId: '6fd2c87f-b296-42f0-b197-1e91e994b900',
            skuPartNumber: 'ENTERPRISEPACK',
            capabilityStatus: 'Enabled',
            appliesTo: 'User',
            consumedUnits: 12,
            prepaidUnits: {
              enabled: 20,
              warning: 1,
              suspended: 0,
              lockedOut: 0,
            },
            servicePlans: [{ servicePlanId: 'plan-1' }, { servicePlanId: 'plan-2' }],
          },
        ],
      },
    });

    const service = require('../src/services/m365');
    const result = await service.getLicenses();

    expect(result.resources).toEqual([
      {
        id: 'sku-row-1',
        skuId: '6fd2c87f-b296-42f0-b197-1e91e994b900',
        productDisplayName: 'Office 365 E3',
        skuPartNumber: 'ENTERPRISEPACK',
        stringId: 'ENTERPRISEPACK',
        capabilityStatus: 'Enabled',
        appliesTo: 'User',
        consumedUnits: 12,
        enabledUnits: 20,
        warningUnits: 1,
        suspendedUnits: 0,
        lockedOutUnits: 0,
        availableUnits: 8,
        hasFriendlyName: true,
        servicePlanCount: 2,
      },
    ]);
  });

  test('getDistributionGroups uses advanced query headers and normalizes results', async () => {
    process.env = {
      M365_TENANT_ID: 'tenant-id',
      M365_CLIENT_ID: 'client-id',
      M365_CLIENT_SECRET: 'client-secret',
    };

    axios.post.mockResolvedValueOnce({ data: { access_token: 'graph-token' } });
    axios.get.mockResolvedValueOnce({
      data: {
        value: [
          {
            id: 'group-1',
            displayName: 'Ops Notifications',
            mail: 'ops@example.com',
            mailNickname: 'ops',
            description: 'Operations alerts',
            onPremisesSyncEnabled: true,
            proxyAddresses: ['SMTP:ops@example.com', 'smtp:ops2@example.com'],
            createdDateTime: '2025-02-01T00:00:00Z',
          },
        ],
      },
    });

    const service = require('../src/services/m365');
    const result = await service.getDistributionGroups();

    expect(axios.get).toHaveBeenCalledWith(
      expect.stringContaining('/groups?'),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer graph-token',
          ConsistencyLevel: 'eventual',
        }),
      }),
    );
    expect(result.resources[0]).toEqual({
      id: 'group-1',
      displayName: 'Ops Notifications',
      mail: 'ops@example.com',
      alias: 'ops',
      description: 'Operations alerts',
      onPremisesSyncEnabled: true,
      proxyAddressCount: 2,
      createdDateTime: '2025-02-01T00:00:00Z',
    });
  });

  test('getSharedMailboxes keeps only shared mailbox users and ignores 404 mailbox settings', async () => {
    process.env = {
      M365_TENANT_ID: 'tenant-id',
      M365_CLIENT_ID: 'client-id',
      M365_CLIENT_SECRET: 'client-secret',
    };

    axios.post.mockResolvedValueOnce({ data: { access_token: 'graph-token' } });
    axios.get.mockImplementation((url) => {
      if (url.includes('/users?$select=')) {
        return Promise.resolve({
          data: {
            value: [
              {
                id: 'shared-1',
                displayName: 'Shared Mailbox One',
                userPrincipalName: 'shared.one@example.com',
                mail: 'shared.one@example.com',
                userType: 'Member',
                accountEnabled: false,
                onPremisesSyncEnabled: false,
              },
              {
                id: 'user-1',
                displayName: 'Normal User',
                userPrincipalName: 'user.one@example.com',
                mail: 'user.one@example.com',
                userType: 'Member',
                accountEnabled: true,
                onPremisesSyncEnabled: true,
              },
              {
                id: 'missing-mailbox',
                displayName: 'Mailbox Missing',
                userPrincipalName: 'missing@example.com',
                mail: 'missing@example.com',
                userType: 'Member',
                accountEnabled: true,
                onPremisesSyncEnabled: false,
              },
            ],
          },
        });
      }

      if (url.includes('/users/shared-1/mailboxSettings/userPurpose')) {
        return Promise.resolve({ data: { value: 'shared' } });
      }

      if (url.includes('/users/user-1/mailboxSettings/userPurpose')) {
        return Promise.resolve({ data: { value: 'user' } });
      }

      if (url.includes('/users/missing-mailbox/mailboxSettings/userPurpose')) {
        return Promise.reject({ response: { status: 404 } });
      }

      throw new Error(`Unhandled request URL: ${url}`);
    });

    const service = require('../src/services/m365');
    const result = await service.getSharedMailboxes();

    expect(result.totalCount).toBe(1);
    expect(result.resources).toEqual([
      {
        id: 'shared-1',
        displayName: 'Shared Mailbox One',
        userPrincipalName: 'shared.one@example.com',
        mail: 'shared.one@example.com',
        accountEnabled: false,
        onPremisesSyncEnabled: false,
        mailboxType: 'shared',
      },
    ]);
  });
});
