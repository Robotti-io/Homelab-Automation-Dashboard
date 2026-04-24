const { DefaultAzureCredential } = require('@azure/identity');
const { DnsManagementClient } = require('@azure/arm-dns');
const { ResourceManagementClient } = require('@azure/arm-resources');

const inventoryConfigs = {
  resourceGroups: {
    displayName: 'Resource Groups',
    provider: 'Microsoft.Resources',
    list: async (client, subscriptionId) => {
      const resources = [];

      for await (const resourceGroup of client.resourceGroups.list()) {
        resources.push(normalizeResourceGroup(resourceGroup, subscriptionId));
      }

      return resources;
    },
  },
  webApps: {
    displayName: 'App Service Web Apps',
    provider: 'Microsoft.Web',
    resourceType: 'Microsoft.Web/sites',
    include: (resource) => !isFunctionApp(resource),
  },
  functionApps: {
    displayName: 'Function Apps',
    provider: 'Microsoft.Web',
    resourceType: 'Microsoft.Web/sites',
    include: (resource) => isFunctionApp(resource),
  },
  storageAccounts: {
    displayName: 'Storage Accounts',
    provider: 'Microsoft.Storage',
    resourceType: 'Microsoft.Storage/storageAccounts',
  },
  serviceBusNamespaces: {
    displayName: 'Service Bus Namespaces',
    provider: 'Microsoft.ServiceBus',
    resourceType: 'Microsoft.ServiceBus/namespaces',
  },
  applicationInsights: {
    displayName: 'Application Insights',
    provider: 'Microsoft.Insights',
    resourceType: 'Microsoft.Insights/components',
  },
};

function getSubscriptionId() {
  const subscriptionId = process.env.AZURE_SUBSCRIPTION_ID;
  if (!subscriptionId) {
    throw new Error('AZURE_SUBSCRIPTION_ID must be set in environment variables.');
  }

  return subscriptionId;
}

function createAzureCredential() {
  return new DefaultAzureCredential();
}

function createResourceManagementClient(subscriptionId) {
  return new ResourceManagementClient(createAzureCredential(), subscriptionId);
}

function buildPortalUrl(id) {
  return id ? `https://portal.azure.com/#@/resource${id}` : '';
}

function extractResourceGroup(id) {
  const segments = typeof id === 'string' ? id.split('/') : [];
  const resourceGroupIndex = segments.findIndex((segment) => segment === 'resourceGroups');

  return resourceGroupIndex >= 0 ? segments[resourceGroupIndex + 1] || '' : '';
}

function isFunctionApp(resource) {
  return String(resource?.kind || '').toLowerCase().includes('functionapp');
}

function normalizeResourceGroup(resourceGroup, subscriptionId) {
  return {
    id: resourceGroup.id || '',
    name: resourceGroup.name || '',
    provider: 'Microsoft.Resources',
    resourceType: 'Microsoft.Resources/resourceGroups',
    resourceGroup: resourceGroup.name || '',
    location: resourceGroup.location || '',
    subscriptionId,
    kind: '',
    tags: resourceGroup.tags || {},
    portalUrl: buildPortalUrl(resourceGroup.id),
    relationships: {},
    childrenSummary: { loaded: false, itemCount: null },
  };
}

function normalizeResource(resource, subscriptionId, provider) {
  const resourceGroup = resource.resourceGroup || extractResourceGroup(resource.id);

  return {
    id: resource.id || '',
    name: resource.name || '',
    provider,
    resourceType: resource.type || '',
    resourceGroup,
    location: resource.location || '',
    subscriptionId,
    kind: resource.kind || '',
    tags: resource.tags || {},
    portalUrl: buildPortalUrl(resource.id),
    relationships: resourceGroup ? { resourceGroup } : {},
    childrenSummary: { loaded: false, itemCount: null },
  };
}

function sortResources(resources) {
  return [...resources].sort((left, right) => {
    const leftGroup = left.resourceGroup || '';
    const rightGroup = right.resourceGroup || '';

    if (leftGroup !== rightGroup) {
      return leftGroup.localeCompare(rightGroup);
    }

    return (left.name || '').localeCompare(right.name || '');
  });
}

async function listResourcesByType(client, resourceType, include, subscriptionId, provider) {
  const resources = [];

  for await (const resource of client.resources.list({ filter: `resourceType eq '${resourceType}'` })) {
    if (!include || include(resource)) {
      resources.push(normalizeResource(resource, subscriptionId, provider));
    }
  }

  return resources;
}

async function getInventory(category) {
  const config = inventoryConfigs[category];

  if (!config) {
    throw new Error(`Unsupported Azure inventory category: ${category}`);
  }

  const subscriptionId = getSubscriptionId();
  const client = createResourceManagementClient(subscriptionId);
  const resources = config.list
    ? await config.list(client, subscriptionId)
    : await listResourcesByType(client, config.resourceType, config.include, subscriptionId, config.provider);

  return {
    category,
    displayName: config.displayName,
    topLevelOnly: true,
    totalCount: resources.length,
    loadedAt: new Date().toISOString(),
    resources: sortResources(resources),
  };
}

exports.getDNSZones = async function getDNSZones() {
  const subscriptionId = getSubscriptionId();
  const credential = createAzureCredential();
  const client = new DnsManagementClient(credential, subscriptionId);
  const zones = [];
  const subscriptionIdForUrl = subscriptionId;
  for await (const zone of client.zones.list()) {
    zones.push({
      name: zone.name,
      resourceGroup: zone.id.split('/')[4],
      tags: zone.tags || {},
      subscriptionId: subscriptionIdForUrl,
    });
  }
  return zones;
};

exports.getDNSZoneRecords = async function listDnsZoneRecords(subscriptionId, resourceGroup, zoneName, all) {
  const credential = createAzureCredential();
  const client = new DnsManagementClient(credential, subscriptionId);
  if (all) {
    const records = [];
    for await (const record of client.recordSets.listByDnsZone(resourceGroup, zoneName)) {
      let values = [];
      if (record.aRecords) values = record.aRecords.map(r => r.ipv4Address);
      else if (record.aaaaRecords) values = record.aaaaRecords.map(r => r.ipv6Address);
      else if (record.cnameRecord) values = [record.cnameRecord.cname];
      else if (record.mxRecords) values = record.mxRecords.map(r => `${r.preference} ${r.exchange}`);
      else if (record.txtRecords) values = record.txtRecords.flatMap(r => r.value);
      else if (record.nsRecords) values = record.nsRecords.map(r => r.nsdname);
      else if (record.srvRecords) values = record.srvRecords.map(r => `${r.priority} ${r.weight} ${r.port} ${r.target}`);
      else if (record.ptrRecords) values = record.ptrRecords.map(r => r.ptrdname);
      else if (record.soaRecord) values = [record.soaRecord.host];
      else if (record.caaRecords) values = record.caaRecords.map(r => `${r.flags} ${r.tag} ${r.value}`);
      else if (record.aliasRecords) values = record.aliasRecords.map(r => r.azureResourceName);
      records.push({
        name: record.name,
        type: record.type.split('/').pop(),
        ttl: record.ttl,
        values,
      });
    }
    return { records };
  }
  let count = 0;
  const iterator = client.recordSets.listByDnsZone(resourceGroup, zoneName)[Symbol.asyncIterator]();
  while (true) {
    const { done } = await iterator.next();
    if (done) break;
    count++;
  }
  return { count };
};

exports.getResourceGroups = async function getResourceGroups() {
  return getInventory('resourceGroups');
};

exports.getWebApps = async function getWebApps() {
  return getInventory('webApps');
};

exports.getFunctionApps = async function getFunctionApps() {
  return getInventory('functionApps');
};

exports.getStorageAccounts = async function getStorageAccounts() {
  return getInventory('storageAccounts');
};

exports.getServiceBusNamespaces = async function getServiceBusNamespaces() {
  return getInventory('serviceBusNamespaces');
};

exports.getApplicationInsightsResources = async function getApplicationInsightsResources() {
  return getInventory('applicationInsights');
};
