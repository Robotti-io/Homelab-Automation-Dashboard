jest.mock('@azure/identity', () => ({
  DefaultAzureCredential: jest.fn(() => ({})),
}));

jest.mock('@azure/arm-dns', () => ({
  DnsManagementClient: jest.fn(),
}));

jest.mock('@azure/arm-resources', () => ({
  ResourceManagementClient: jest.fn(),
}));

const { DnsManagementClient } = require('@azure/arm-dns');
const { ResourceManagementClient } = require('@azure/arm-resources');

describe('azure service', () => {
  const prevEnv = process.env;

  afterEach(() => {
    process.env = prevEnv;
    jest.clearAllMocks();
  });

  test('getDNSZones throws without AZURE_SUBSCRIPTION_ID', async () => {
    process.env = {};
    const service = require('../src/services/azure');
    await expect(service.getDNSZones()).rejects.toThrow('AZURE_SUBSCRIPTION_ID');
  });

  test('getDNSZones lists zones and derives resourceGroup', async () => {
    process.env = { AZURE_SUBSCRIPTION_ID: 'sub' };

    DnsManagementClient.mockImplementation(() => ({
      zones: {
        list: async function* () {
          yield {
            name: 'zone1',
            id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.Network/dnszones/zone1',
            tags: { env: 'test' },
          };
        },
      },
    }));

    const service = require('../src/services/azure');
    const zones = await service.getDNSZones();

    expect(zones).toEqual([
      {
        name: 'zone1',
        resourceGroup: 'rg',
        tags: { env: 'test' },
        subscriptionId: 'sub',
      },
    ]);
  });

  test('getDNSZoneRecords returns count when all=false and records when all=true', async () => {
    process.env = { ...prevEnv, AZURE_SUBSCRIPTION_ID: 'sub' };

    DnsManagementClient.mockImplementation(() => ({
      recordSets: {
        listByDnsZone: (resourceGroup, zoneName) => {
          // basic sanity (ensures args are passed correctly)
          if (resourceGroup !== 'rg' || zoneName !== 'zone') throw new Error('bad args');

          return {
            async *[Symbol.asyncIterator]() {
              yield { name: '@', type: 'Microsoft.Network/dnszones/A', ttl: 60, aRecords: [{ ipv4Address: '1.2.3.4' }] };
              yield { name: 'www', type: 'Microsoft.Network/dnszones/CNAME', ttl: 300, cnameRecord: { cname: 'example.com' } };
              yield { name: 'txt', type: 'Microsoft.Network/dnszones/TXT', ttl: 120, txtRecords: [{ value: ['v1', 'v2'] }] };
            },
          };
        },
      },
    }));

    const service = require('../src/services/azure');

    const countResult = await service.getDNSZoneRecords('sub', 'rg', 'zone', false);
    expect(countResult).toEqual({ count: 3 });

    const allResult = await service.getDNSZoneRecords('sub', 'rg', 'zone', true);
    expect(allResult.records).toEqual([
      { name: '@', type: 'A', ttl: 60, values: ['1.2.3.4'] },
      { name: 'www', type: 'CNAME', ttl: 300, values: ['example.com'] },
      { name: 'txt', type: 'TXT', ttl: 120, values: ['v1', 'v2'] },
    ]);
  });

  test('getResourceGroups lists normalized resource groups', async () => {
    process.env = { AZURE_SUBSCRIPTION_ID: 'sub' };

    ResourceManagementClient.mockImplementation(() => ({
      resourceGroups: {
        list: async function* () {
          yield {
            id: '/subscriptions/sub/resourceGroups/rg-one',
            name: 'rg-one',
            location: 'eastus',
            tags: { env: 'prod' },
          };
        },
      },
      resources: {
        list: jest.fn(),
      },
    }));

    const service = require('../src/services/azure');
    const result = await service.getResourceGroups();

    expect(result.category).toBe('resourceGroups');
    expect(result.totalCount).toBe(1);
    expect(result.resources).toEqual([
      {
        id: '/subscriptions/sub/resourceGroups/rg-one',
        name: 'rg-one',
        provider: 'Microsoft.Resources',
        resourceType: 'Microsoft.Resources/resourceGroups',
        resourceGroup: 'rg-one',
        location: 'eastus',
        subscriptionId: 'sub',
        kind: '',
        tags: { env: 'prod' },
        portalUrl: 'https://portal.azure.com/#@/resource/subscriptions/sub/resourceGroups/rg-one',
        relationships: {},
        childrenSummary: { loaded: false, itemCount: null },
      },
    ]);
    expect(typeof result.loadedAt).toBe('string');
  });

  test('getWebApps and getFunctionApps split Microsoft.Web/sites by kind', async () => {
    process.env = { AZURE_SUBSCRIPTION_ID: 'sub' };
    const list = jest.fn(({ filter }) => {
      expect(filter).toBe("resourceType eq 'Microsoft.Web/sites'");

      return {
        async *[Symbol.asyncIterator]() {
          yield {
            id: '/subscriptions/sub/resourceGroups/rg-app/providers/Microsoft.Web/sites/web-one',
            name: 'web-one',
            type: 'Microsoft.Web/sites',
            kind: 'app',
            location: 'centralus',
            tags: { tier: 'frontend' },
          };
          yield {
            id: '/subscriptions/sub/resourceGroups/rg-func/providers/Microsoft.Web/sites/function-one',
            name: 'function-one',
            type: 'Microsoft.Web/sites',
            kind: 'functionapp,linux',
            location: 'westus',
            tags: { tier: 'jobs' },
          };
        },
      };
    });

    ResourceManagementClient.mockImplementation(() => ({
      resourceGroups: {
        list: jest.fn(),
      },
      resources: {
        list,
      },
    }));

    const service = require('../src/services/azure');
    const webApps = await service.getWebApps();
    const functionApps = await service.getFunctionApps();

    expect(webApps.resources).toHaveLength(1);
    expect(webApps.resources[0].name).toBe('web-one');
    expect(webApps.resources[0].resourceGroup).toBe('rg-app');

    expect(functionApps.resources).toHaveLength(1);
    expect(functionApps.resources[0].name).toBe('function-one');
    expect(functionApps.resources[0].resourceGroup).toBe('rg-func');

    expect(list).toHaveBeenCalledTimes(2);
  });
});
