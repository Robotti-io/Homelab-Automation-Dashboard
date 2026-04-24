const axios = require('axios');
const { getSkuCatalogEntry } = require('./m365SkuCatalog');

const GRAPH_BASE_URL = 'https://graph.microsoft.com/v1.0';
const GRAPH_SCOPE = 'https://graph.microsoft.com/.default';
const PAGE_SIZE = 999;
const SHARED_MAILBOX_CONCURRENCY = 10;

function getCredentialValue(primaryName, fallbackName) {
  return process.env[primaryName] || process.env[fallbackName] || '';
}

function getM365Credentials() {
  const tenantId = getCredentialValue('M365_TENANT_ID', 'AZURE_TENANT_ID');
  const clientId = getCredentialValue('M365_CLIENT_ID', 'AZURE_CLIENT_ID');
  const clientSecret = getCredentialValue('M365_CLIENT_SECRET', 'AZURE_CLIENT_SECRET');
  const missingFields = [];

  if (!tenantId) {
    missingFields.push('M365_TENANT_ID or AZURE_TENANT_ID');
  }

  if (!clientId) {
    missingFields.push('M365_CLIENT_ID or AZURE_CLIENT_ID');
  }

  if (!clientSecret) {
    missingFields.push('M365_CLIENT_SECRET or AZURE_CLIENT_SECRET');
  }

  if (missingFields.length) {
    throw new Error(`Microsoft 365 credentials must be set in environment variables: ${missingFields.join(', ')}.`);
  }

  return { tenantId, clientId, clientSecret };
}

function formatGraphErrorMessage(prefix, error) {
  const responseMessage = error.response?.data?.error_description || error.response?.data?.error?.message;
  const message = responseMessage || error.message || 'Unknown error.';

  return new Error(`${prefix}: ${message}`);
}

function resolveGraphUrl(pathOrUrl) {
  return pathOrUrl.startsWith('http') ? pathOrUrl : `${GRAPH_BASE_URL}${pathOrUrl}`;
}

async function acquireAccessToken() {
  const { tenantId, clientId, clientSecret } = getM365Credentials();
  const requestBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'client_credentials',
    scope: GRAPH_SCOPE,
  });

  try {
    const response = await axios.post(
      `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
      requestBody.toString(),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      },
    );

    if (!response.data?.access_token) {
      throw new Error('Microsoft Graph token response did not include an access token.');
    }

    return response.data.access_token;
  } catch (error) {
    throw formatGraphErrorMessage('Failed to acquire Microsoft Graph access token', error);
  }
}

async function graphRequest(pathOrUrl, accessToken, extraHeaders = {}) {
  return axios.get(resolveGraphUrl(pathOrUrl), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...extraHeaders,
    },
  });
}

async function graphGet(pathOrUrl, accessToken, extraHeaders = {}) {
  try {
    const response = await graphRequest(pathOrUrl, accessToken, extraHeaders);
    return response.data;
  } catch (error) {
    throw formatGraphErrorMessage(`Microsoft Graph request failed for ${pathOrUrl}`, error);
  }
}

async function graphGetCollection(pathOrUrl, accessToken, extraHeaders = {}) {
  const items = [];
  let nextUrl = pathOrUrl;

  while (nextUrl) {
    const payload = await graphGet(nextUrl, accessToken, extraHeaders);

    if (!Array.isArray(payload.value)) {
      throw new Error(`Microsoft Graph collection response for ${pathOrUrl} did not include a value array.`);
    }

    items.push(...payload.value);
    nextUrl = payload['@odata.nextLink'] || '';
  }

  return items;
}

function buildInventory(category, displayName, resources) {
  return {
    category,
    displayName,
    totalCount: resources.length,
    loadedAt: new Date().toISOString(),
    resources,
  };
}

function sortByDisplayName(resources) {
  return [...resources].sort((left, right) => {
    const leftName = left.displayName || left.skuPartNumber || left.mail || '';
    const rightName = right.displayName || right.skuPartNumber || right.mail || '';

    return leftName.localeCompare(rightName);
  });
}

function normalizeUser(user) {
  return {
    id: user.id || '',
    displayName: user.displayName || '',
    userPrincipalName: user.userPrincipalName || '',
    mail: user.mail || '',
    userType: user.userType || '',
    accountEnabled: Boolean(user.accountEnabled),
    onPremisesSyncEnabled: Boolean(user.onPremisesSyncEnabled),
    assignedLicenseCount: Array.isArray(user.assignedLicenses) ? user.assignedLicenses.length : 0,
    createdDateTime: user.createdDateTime || '',
  };
}

function normalizeLicense(sku) {
  const enabledUnits = Number(sku.prepaidUnits?.enabled || 0);
  const consumedUnits = Number(sku.consumedUnits || 0);
  const skuCatalogEntry = getSkuCatalogEntry({
    skuId: sku.skuId,
    skuPartNumber: sku.skuPartNumber,
  });

  return {
    id: sku.id || sku.skuId || '',
    skuId: sku.skuId || '',
    productDisplayName: skuCatalogEntry?.productDisplayName || sku.skuPartNumber || sku.skuId || '',
    skuPartNumber: sku.skuPartNumber || '',
    stringId: skuCatalogEntry?.stringId || sku.skuPartNumber || '',
    capabilityStatus: sku.capabilityStatus || '',
    appliesTo: sku.appliesTo || '',
    consumedUnits,
    enabledUnits,
    warningUnits: Number(sku.prepaidUnits?.warning || 0),
    suspendedUnits: Number(sku.prepaidUnits?.suspended || 0),
    lockedOutUnits: Number(sku.prepaidUnits?.lockedOut || 0),
    availableUnits: Math.max(enabledUnits - consumedUnits, 0),
    hasFriendlyName: Boolean(skuCatalogEntry?.productDisplayName),
    servicePlanCount: Array.isArray(sku.servicePlans) ? sku.servicePlans.length : 0,
  };
}

function normalizeDistributionGroup(group) {
  return {
    id: group.id || '',
    displayName: group.displayName || '',
    mail: group.mail || '',
    alias: group.mailNickname || '',
    description: group.description || '',
    onPremisesSyncEnabled: Boolean(group.onPremisesSyncEnabled),
    proxyAddressCount: Array.isArray(group.proxyAddresses) ? group.proxyAddresses.length : 0,
    createdDateTime: group.createdDateTime || '',
  };
}

function normalizeSharedMailbox(user, userPurpose) {
  return {
    id: user.id || '',
    displayName: user.displayName || '',
    userPrincipalName: user.userPrincipalName || '',
    mail: user.mail || '',
    accountEnabled: Boolean(user.accountEnabled),
    onPremisesSyncEnabled: Boolean(user.onPremisesSyncEnabled),
    mailboxType: userPurpose || 'shared',
  };
}

async function mapWithConcurrency(items, concurrency, mapItem) {
  if (!items.length) {
    return [];
  }

  const results = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      results[currentIndex] = await mapItem(items[currentIndex], currentIndex);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);

  return results;
}

async function getMailboxUserPurpose(accessToken, user) {
  const path = `/users/${encodeURIComponent(user.id || user.userPrincipalName)}/mailboxSettings/userPurpose`;

  try {
    const response = await graphRequest(path, accessToken);
    return typeof response.data?.value === 'string' ? response.data.value : '';
  } catch (error) {
    if (error.response?.status === 404) {
      return '';
    }

    throw formatGraphErrorMessage(`Failed to inspect mailbox settings for ${user.userPrincipalName || user.id}`, error);
  }
}

exports.getUsers = async function getUsers() {
  const accessToken = await acquireAccessToken();
  const users = await graphGetCollection(
    `/users?$select=id,displayName,userPrincipalName,mail,userType,accountEnabled,onPremisesSyncEnabled,assignedLicenses,createdDateTime&$top=${PAGE_SIZE}`,
    accessToken,
  );

  return buildInventory('users', 'M365 Users', sortByDisplayName(users.map(normalizeUser)));
};

exports.getLicenses = async function getLicenses() {
  const accessToken = await acquireAccessToken();
  const skus = await graphGetCollection('/subscribedSkus', accessToken);

  return buildInventory('licenses', 'M365 Licenses', sortByDisplayName(skus.map(normalizeLicense)));
};

exports.getDistributionGroups = async function getDistributionGroups() {
  const accessToken = await acquireAccessToken();
  const filter = encodeURIComponent("NOT groupTypes/any(c:c eq 'Unified') and mailEnabled eq true and securityEnabled eq false");
  const select = encodeURIComponent('id,displayName,mail,mailNickname,description,onPremisesSyncEnabled,proxyAddresses,createdDateTime');
  const groups = await graphGetCollection(
    `/groups?$filter=${filter}&$count=true&$select=${select}&$top=${PAGE_SIZE}`,
    accessToken,
    { ConsistencyLevel: 'eventual' },
  );

  return buildInventory('distributionGroups', 'M365 Distribution Groups', sortByDisplayName(groups.map(normalizeDistributionGroup)));
};

exports.getSharedMailboxes = async function getSharedMailboxes() {
  const accessToken = await acquireAccessToken();
  const users = await graphGetCollection(
    `/users?$select=id,displayName,userPrincipalName,mail,userType,accountEnabled,onPremisesSyncEnabled&$top=${PAGE_SIZE}`,
    accessToken,
  );
  const mailboxCandidates = users.filter((user) => user.mail && user.userType !== 'Guest');
  const mailboxTypes = await mapWithConcurrency(mailboxCandidates, SHARED_MAILBOX_CONCURRENCY, async (user) => {
    const userPurpose = await getMailboxUserPurpose(accessToken, user);

    return userPurpose === 'shared' ? normalizeSharedMailbox(user, userPurpose) : null;
  });

  return buildInventory(
    'sharedMailboxes',
    'M365 Shared Mailboxes',
    sortByDisplayName(mailboxTypes.filter(Boolean)),
  );
};
