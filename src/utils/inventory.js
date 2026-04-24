const { createHash } = require('crypto');
const { parseStringPromise } = require('xml2js');

const SUPPORTED_IMPORT_SOURCES = [
  {
    sourceType: 'opnsense',
    label: 'OPNSense Firewall',
    description: 'Firewall interfaces, DHCP reservations, and firewall rules from an OPNSense XML export.',
    acceptedExtensions: ['.xml'],
    maxBytes: 2 * 1024 * 1024,
  },
  {
    sourceType: 'windows-dns',
    label: 'Windows DNS Zone',
    description: 'DNS records from a Windows DNS zone export.',
    acceptedExtensions: ['.dns', '.txt'],
    maxBytes: 1024 * 1024,
  },
  {
    sourceType: 'nginx',
    label: 'NGINX Configuration',
    description: 'Externally exposed websites and proxy destinations from an NGINX config export.',
    acceptedExtensions: ['.conf', '.txt'],
    maxBytes: 1024 * 1024,
  },
];

const ENTITY_TYPES = ['networks', 'hosts', 'dnsRecords', 'firewallRules', 'websites', 'relationships'];

function createEmptyInventory() {
  return {
    schemaVersion: 2,
    metadata: {
      updatedAt: null,
    },
    imports: {},
    manual: {
      networks: [],
    },
    notes: {
      network: {},
      host: {},
      dnsRecord: {},
      firewallRule: {},
      website: {},
    },
    networks: [],
    hosts: [],
    dnsRecords: [],
    firewallRules: [],
    websites: [],
    relationships: [],
  };
}

function normalizeInventoryData(rawData) {
  const next = createEmptyInventory();
  const source = rawData && typeof rawData === 'object' ? rawData : {};

  if (source.schemaVersion === 2) {
    next.metadata = Object.assign({}, next.metadata, source.metadata || {});
    next.imports = normalizeImports(source.imports);
    next.manual = normalizeManual(source.manual);
    next.notes = normalizeNotes(source.notes);
  } else {
    next.manual.networks = normalizeLegacyNetworks(source.networks || []);
  }

  return buildInventoryState(next);
}

function normalizeImports(imports) {
  const next = {};

  if (!imports || typeof imports !== 'object') {
    return next;
  }

  Object.keys(imports).forEach((sourceType) => {
    const snapshot = imports[sourceType];

    if (!snapshot || typeof snapshot !== 'object') {
      return;
    }

    next[sourceType] = {
      sourceType,
      fileName: normalizeText(snapshot.fileName),
      importedAt: normalizeText(snapshot.importedAt),
      counts: Object.assign({}, snapshot.counts || {}),
      warnings: arrayify(snapshot.warnings).map(normalizeIssue),
      conflicts: arrayify(snapshot.conflicts).map(normalizeIssue),
      unsupportedSections: arrayify(snapshot.unsupportedSections).map(normalizeIssue),
      entities: normalizeSnapshotEntities(snapshot.entities),
      meta: snapshot.meta && typeof snapshot.meta === 'object' ? snapshot.meta : {},
    };
  });

  return next;
}

function normalizeSnapshotEntities(entities) {
  const next = {
    networks: [],
    hosts: [],
    dnsRecords: [],
    firewallRules: [],
    websites: [],
  };

  if (!entities || typeof entities !== 'object') {
    return next;
  }

  Object.keys(next).forEach((key) => {
    next[key] = arrayify(entities[key]).map((entity) => (entity && typeof entity === 'object' ? entity : {}));
  });

  return next;
}

function normalizeManual(manual) {
  const next = { networks: [] };

  if (!manual || typeof manual !== 'object') {
    return next;
  }

  next.networks = normalizeLegacyNetworks(manual.networks || []);
  return next;
}

function normalizeLegacyNetworks(networks) {
  return arrayify(networks)
    .map((network) => {
      if (!network || typeof network !== 'object') {
        return null;
      }

      return {
        id: network.id || Date.now(),
        name: normalizeText(network.name),
        cidr: normalizeText(network.cidr),
        subnets: arrayify(network.subnets),
        hosts: arrayify(network.hosts).map((host) => ({
          name: normalizeText(host && host.name),
          ip: normalizeText(host && host.ip),
          services: arrayify(host && host.services).map((service) => ({
            name: normalizeText(service && service.name),
            port: normalizeText(service && service.port),
          })),
        })),
      };
    })
    .filter(Boolean);
}

function normalizeNotes(notes) {
  const next = createEmptyInventory().notes;

  if (!notes || typeof notes !== 'object') {
    return next;
  }

  Object.keys(next).forEach((entityType) => {
    const sourceNotes = notes[entityType];

    if (!sourceNotes || typeof sourceNotes !== 'object') {
      return;
    }

    next[entityType] = {};
    Object.keys(sourceNotes).forEach((entityId) => {
      next[entityType][entityId] = normalizeText(sourceNotes[entityId]);
    });
  });

  return next;
}

function buildInventoryState(baseData) {
  const next = createEmptyInventory();
  next.metadata = Object.assign({}, next.metadata, baseData.metadata || {});
  next.imports = normalizeImports(baseData.imports);
  next.manual = normalizeManual(baseData.manual);
  next.notes = normalizeNotes(baseData.notes);

  next.networks = buildNetworks(next);
  next.hosts = buildHosts(next);
  next.dnsRecords = buildDnsRecords(next);
  next.firewallRules = buildFirewallRules(next);
  next.websites = buildWebsites(next);
  next.relationships = buildRelationships(next);

  return next;
}

function buildNetworks(inventory) {
  const groups = new Map();

  arrayify(inventory.manual.networks).forEach((network) => {
    const key = normalizeNetworkKey(network.cidr, network.name, `manual-${network.id}`);
    const current = groups.get(key) || {
      id: makeEntityId('network', key),
      entityType: 'network',
      key,
      name: '',
      cidr: '',
      interfaceNames: [],
      deviceNames: [],
      gateways: [],
      sourceTypes: [],
      sources: [],
      imported: false,
      manual: false,
    };

    current.name = current.name || network.name || network.cidr || key;
    current.cidr = current.cidr || network.cidr || '';
    current.sourceTypes = uniqueStrings(current.sourceTypes.concat(['manual']));
    current.sources.push({ sourceType: 'manual', sourceId: String(network.id) });
    current.manual = true;
    groups.set(key, current);
  });

  getSnapshotEntities(inventory, 'opnsense', 'networks').forEach((network) => {
    const key = normalizeNetworkKey(network.cidr, network.name, network.interfaceName || network.sourceKey);
    const current = groups.get(key) || {
      id: makeEntityId('network', key),
      entityType: 'network',
      key,
      name: '',
      cidr: '',
      interfaceNames: [],
      deviceNames: [],
      gateways: [],
      sourceTypes: [],
      sources: [],
      imported: false,
      manual: false,
    };

    current.name = pickPreferredText(current.name, network.name, network.interfaceDescription, key);
    current.cidr = current.cidr || normalizeText(network.cidr);
    current.interfaceNames = uniqueStrings(current.interfaceNames.concat(arrayify(network.interfaceName)));
    current.deviceNames = uniqueStrings(current.deviceNames.concat(arrayify(network.deviceName)));
    current.gateways = uniqueStrings(current.gateways.concat(arrayify(network.gateway)));
    current.sourceTypes = uniqueStrings(current.sourceTypes.concat(['opnsense']));
    current.sources.push({ sourceType: 'opnsense', sourceId: normalizeText(network.sourceKey || network.interfaceName || key) });
    current.imported = true;
    groups.set(key, current);
  });

  return Array.from(groups.values())
    .map((network) => {
      const finalId = network.manual && !network.imported && network.sources.length === 1 ? String(network.sources[0].sourceId) : network.id;
      return {
        ...network,
        id: finalId,
        note: getEntityNote(inventory.notes, 'network', finalId),
      };
    })
    .sort(sortByNameThenKey);
}

function buildHosts(inventory) {
  const contributions = [];

  arrayify(inventory.manual.networks).forEach((network) => {
    arrayify(network.hosts).forEach((host, index) => {
      contributions.push({
        sourceType: 'manual',
        sourceId: `${network.id}:${index}`,
        hostname: normalizeText(host.name),
        fqdn: normalizeFqdn(host.name),
        ipAddress: normalizeText(host.ip),
        networkKey: normalizeNetworkKey(network.cidr, network.name, `manual-${network.id}`),
        services: arrayify(host.services),
        labels: [normalizeText(host.name)],
      });
    });
  });

  getSnapshotEntities(inventory, 'opnsense', 'hosts').forEach((host) => {
    contributions.push({
      sourceType: 'opnsense',
      sourceId: normalizeText(host.sourceKey || host.hostname || host.ipAddress),
      hostname: normalizeText(host.hostname),
      fqdn: normalizeFqdn(host.fqdn || host.hostname),
      ipAddress: normalizeText(host.ipAddress),
      macAddress: normalizeText(host.macAddress),
      networkKey: normalizeText(host.networkKey),
      services: [],
      labels: uniqueStrings([host.hostname, host.fqdn, host.description]),
    });
  });

  getSnapshotEntities(inventory, 'windows-dns', 'hosts').forEach((host) => {
    contributions.push({
      sourceType: 'windows-dns',
      sourceId: normalizeText(host.sourceKey || host.fqdn || host.ipAddress),
      hostname: normalizeText(host.hostname),
      fqdn: normalizeFqdn(host.fqdn || host.hostname),
      ipAddress: normalizeText(host.ipAddress),
      services: [],
      labels: uniqueStrings([host.hostname, host.fqdn]),
    });
  });

  const groups = new Map();

  contributions.forEach((contribution) => {
    const key = normalizeHostKey(contribution.fqdn, contribution.hostname, contribution.ipAddress, contribution.sourceId);
    const current = groups.get(key) || {
      id: makeEntityId('host', key),
      entityType: 'host',
      key,
      hostname: '',
      fqdn: '',
      ipAddresses: [],
      macAddresses: [],
      networkIds: [],
      labels: [],
      services: [],
      sourceTypes: [],
      sources: [],
      imported: false,
      manual: false,
    };

    current.hostname = pickPreferredText(current.hostname, contribution.hostname, extractHostLabel(contribution.fqdn), contribution.ipAddress);
    current.fqdn = pickPreferredText(current.fqdn, contribution.fqdn, contribution.hostname);
    current.ipAddresses = uniqueStrings(current.ipAddresses.concat(arrayify(contribution.ipAddress)));
    current.macAddresses = uniqueStrings(current.macAddresses.concat(arrayify(contribution.macAddress)));
    current.labels = uniqueStrings(current.labels.concat(arrayify(contribution.labels)));
    current.services = current.services.concat(arrayify(contribution.services));
    current.sourceTypes = uniqueStrings(current.sourceTypes.concat(arrayify(contribution.sourceType)));
    current.sources.push({ sourceType: contribution.sourceType, sourceId: contribution.sourceId });
    current.imported = current.imported || contribution.sourceType !== 'manual';
    current.manual = current.manual || contribution.sourceType === 'manual';

    const networkId = findNetworkIdByContribution(inventory.networks, contribution.networkKey, contribution.ipAddress);
    if (networkId) {
      current.networkIds = uniqueStrings(current.networkIds.concat([networkId]));
    }

    groups.set(key, current);
  });

  return Array.from(groups.values())
    .map((host) => ({
      ...host,
      primaryIp: host.ipAddresses[0] || '',
      note: getEntityNote(inventory.notes, 'host', host.id),
    }))
    .sort(sortByNameThenKey);
}

function buildDnsRecords(inventory) {
  return getSnapshotEntities(inventory, 'windows-dns', 'dnsRecords')
    .map((record) => ({
      ...record,
      id: record.id || makeEntityId('dns-record', `${record.fqdn}|${record.type}|${record.value || record.target || ''}`),
      entityType: 'dnsRecord',
      note: getEntityNote(inventory.notes, 'dnsRecord', record.id || makeEntityId('dns-record', `${record.fqdn}|${record.type}|${record.value || record.target || ''}`)),
    }))
    .sort((left, right) => `${left.fqdn}:${left.type}`.localeCompare(`${right.fqdn}:${right.type}`));
}

function buildFirewallRules(inventory) {
  return getSnapshotEntities(inventory, 'opnsense', 'firewallRules')
    .map((rule) => ({
      ...rule,
      id: rule.id || makeEntityId('firewall-rule', rule.signature || rule.sourceKey || rule.description || 'firewall-rule'),
      entityType: 'firewallRule',
      note: getEntityNote(inventory.notes, 'firewallRule', rule.id || makeEntityId('firewall-rule', rule.signature || rule.sourceKey || rule.description || 'firewall-rule')),
    }))
    .sort(sortByNameThenKey);
}

function buildWebsites(inventory) {
  return getSnapshotEntities(inventory, 'nginx', 'websites')
    .map((website) => ({
      ...website,
      id: website.id || makeEntityId('website', `${website.externalHostname}|${(website.upstreamTargets || []).join(',')}|${website.classification}`),
      entityType: 'website',
      note: getEntityNote(inventory.notes, 'website', website.id || makeEntityId('website', `${website.externalHostname}|${(website.upstreamTargets || []).join(',')}|${website.classification}`)),
    }))
    .sort(sortByNameThenKey);
}

function buildRelationships(inventory) {
  const relationships = [];
  const hostsByFqdn = new Map();
  const hostsByIp = new Map();
  const websitesByHostname = new Map();
  const networksById = new Map(inventory.networks.map((network) => [network.id, network]));

  inventory.hosts.forEach((host) => {
    if (host.fqdn) {
      hostsByFqdn.set(normalizeFqdn(host.fqdn), host);
    }
    arrayify(host.ipAddresses).forEach((ipAddress) => {
      if (ipAddress) {
        hostsByIp.set(ipAddress, host);
      }
    });
  });

  inventory.websites.forEach((website) => {
    websitesByHostname.set(normalizeFqdn(website.externalHostname), website);
  });

  inventory.dnsRecords.forEach((record) => {
    const normalizedName = normalizeFqdn(record.fqdn);
    const matchingWebsite = websitesByHostname.get(normalizedName);

    if (matchingWebsite) {
      relationships.push(createRelationship('dnsRecordToWebsite', 'dnsRecord', record.id, 'website', matchingWebsite.id, 'matched-external-hostname'));
    }

    if (record.type === 'A') {
      const matchingHost = hostsByIp.get(record.value);

      if (matchingHost) {
        relationships.push(createRelationship('dnsRecordToHost', 'dnsRecord', record.id, 'host', matchingHost.id, 'matched-a-record-ip'));
      } else {
        relationships.push(createUnresolvedRelationship('dnsRecordToHost', 'dnsRecord', record.id, record.value, 'No host matches this A record IP.'));
      }
    }

    if (record.type === 'CNAME') {
      const targetHost = hostsByFqdn.get(normalizeFqdn(record.target));

      if (targetHost) {
        relationships.push(createRelationship('dnsRecordAliasToHost', 'dnsRecord', record.id, 'host', targetHost.id, 'matched-cname-target'));
      } else {
        const targetWebsite = websitesByHostname.get(normalizeFqdn(record.target));
        if (targetWebsite) {
          relationships.push(createRelationship('dnsRecordAliasToWebsite', 'dnsRecord', record.id, 'website', targetWebsite.id, 'matched-cname-target'));
        }
      }
    }

    if (record.type === 'SRV') {
      const matchingHost = hostsByFqdn.get(normalizeFqdn(record.target));

      if (matchingHost) {
        relationships.push(createRelationship('dnsServiceToHost', 'dnsRecord', record.id, 'host', matchingHost.id, `port:${record.port || ''}`));
      } else {
        relationships.push(createUnresolvedRelationship('dnsServiceToHost', 'dnsRecord', record.id, record.target, 'No host matches this SRV target.'));
      }
    }
  });

  inventory.websites.forEach((website) => {
    arrayify(website.upstreamTargets).forEach((upstreamTarget) => {
      const parsed = parseUpstreamTarget(upstreamTarget);
      let linked = false;

      if (parsed.host && hostsByFqdn.has(normalizeFqdn(parsed.host))) {
        const matchingHost = hostsByFqdn.get(normalizeFqdn(parsed.host));
        relationships.push(createRelationship('websiteToHost', 'website', website.id, 'host', matchingHost.id, parsed.raw));
        linked = true;
      }

      if (!linked && parsed.host && hostsByIp.has(parsed.host)) {
        const matchingHost = hostsByIp.get(parsed.host);
        relationships.push(createRelationship('websiteToHost', 'website', website.id, 'host', matchingHost.id, parsed.raw));
        linked = true;
      }

      if (!linked) {
        relationships.push(createUnresolvedRelationship('websiteToUpstream', 'website', website.id, upstreamTarget, 'No host matches this upstream target.'));
      }
    });
  });

  inventory.firewallRules.forEach((rule) => {
    matchFirewallReference(relationships, inventory, rule, 'source', rule.source);
    matchFirewallReference(relationships, inventory, rule, 'destination', rule.destination);
  });

  inventory.hosts.forEach((host) => {
    if (host.ipAddresses.length > 1) {
      relationships.push(createUnresolvedRelationship('hostConflict', 'host', host.id, host.ipAddresses.join(', '), 'Host resolves to multiple IP addresses.'));
    }

    arrayify(host.networkIds).forEach((networkId) => {
      if (networksById.has(networkId)) {
        relationships.push(createRelationship('hostToNetwork', 'host', host.id, 'network', networkId, 'host-in-network'));
      }
    });
  });

  return dedupeRelationships(relationships).sort((left, right) => `${left.relationshipType}:${left.fromId}:${left.toId || left.unresolvedTarget}`.localeCompare(`${right.relationshipType}:${right.fromId}:${right.toId || right.unresolvedTarget}`));
}

function dedupeRelationships(relationships) {
  const seen = new Set();
  return relationships.filter((relationship) => {
    const key = JSON.stringify(sortObjectDeep(relationship));
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function createRelationship(relationshipType, fromType, fromId, toType, toId, detail) {
  return {
    id: makeEntityId('relationship', `${relationshipType}|${fromId}|${toId}|${detail || ''}`),
    relationshipType,
    fromType,
    fromId,
    toType,
    toId,
    detail: normalizeText(detail),
    status: 'resolved',
  };
}

function createUnresolvedRelationship(relationshipType, fromType, fromId, unresolvedTarget, detail) {
  return {
    id: makeEntityId('relationship', `${relationshipType}|${fromId}|${unresolvedTarget}|${detail || ''}`),
    relationshipType,
    fromType,
    fromId,
    toType: null,
    toId: null,
    unresolvedTarget: normalizeText(unresolvedTarget),
    detail: normalizeText(detail),
    status: 'warning',
  };
}

function matchFirewallReference(relationships, inventory, rule, side, reference) {
  if (!reference || reference.kind === 'any') {
    return;
  }

  if (reference.kind === 'self') {
    arrayify(rule.interfaceNames).forEach((interfaceName) => {
      const matchingNetwork = inventory.networks.find((network) => arrayify(network.interfaceNames).includes(interfaceName));
      if (matchingNetwork) {
        relationships.push(createRelationship(`firewallRule${capitalize(side)}ToNetwork`, 'firewallRule', rule.id, 'network', matchingNetwork.id, interfaceName));
      }
    });
    return;
  }

  if (reference.kind === 'address') {
    const matchingHost = findHostByAddress(inventory.hosts, reference.value);
    if (matchingHost) {
      relationships.push(createRelationship(`firewallRule${capitalize(side)}ToHost`, 'firewallRule', rule.id, 'host', matchingHost.id, reference.value));
      return;
    }

    const matchingNetwork = findNetworkByAddress(inventory.networks, reference.value);
    if (matchingNetwork) {
      relationships.push(createRelationship(`firewallRule${capitalize(side)}ToNetwork`, 'firewallRule', rule.id, 'network', matchingNetwork.id, reference.value));
      return;
    }
  }

  if (reference.kind === 'network') {
    const matchingNetwork = inventory.networks.find((network) => arrayify(network.interfaceNames).includes(reference.value) || network.cidr === reference.value);
    if (matchingNetwork) {
      relationships.push(createRelationship(`firewallRule${capitalize(side)}ToNetwork`, 'firewallRule', rule.id, 'network', matchingNetwork.id, reference.value));
      return;
    }
  }

  relationships.push(createUnresolvedRelationship(`firewallRule${capitalize(side)}`, 'firewallRule', rule.id, reference.value, `No inventory match for firewall ${side}.`));
}

function findHostByAddress(hosts, value) {
  const normalized = normalizeText(value).replace('/32', '');
  return hosts.find((host) => arrayify(host.ipAddresses).includes(normalized) || normalizeFqdn(host.fqdn) === normalizeFqdn(value));
}

function findNetworkByAddress(networks, value) {
  const normalized = normalizeText(value);
  if (isCidr(normalized)) {
    return networks.find((network) => network.cidr === normalized);
  }
  if (isIpAddress(normalized)) {
    return networks.find((network) => cidrContains(network.cidr, normalized));
  }
  return null;
}

function getSnapshotEntities(inventory, sourceType, entityType) {
  return arrayify(inventory.imports[sourceType] && inventory.imports[sourceType].entities && inventory.imports[sourceType].entities[entityType]);
}

async function previewImport(inventory, payload, options = {}) {
  const normalizedPayload = normalizeImportPayload(payload);
  const snapshot = await parseImportSnapshot(normalizedPayload);
  const simulatedInventory = applySnapshotToInventory(inventory, snapshot, options);
  return buildImportResult(inventory, simulatedInventory, snapshot, 'preview');
}

async function applyImport(inventory, payload, options = {}) {
  const normalizedPayload = normalizeImportPayload(payload);
  const snapshot = await parseImportSnapshot(normalizedPayload);
  const nextInventory = applySnapshotToInventory(inventory, snapshot, options);
  return {
    inventory: nextInventory,
    result: buildImportResult(inventory, nextInventory, snapshot, 'apply'),
  };
}

function removeImportSource(inventory, sourceType) {
  if (!SUPPORTED_IMPORT_SOURCES.some((source) => source.sourceType === sourceType)) {
    throw new Error('Unsupported import source type.');
  }

  if (!inventory.imports[sourceType]) {
    return { removed: false, inventory };
  }

  const nextInventory = createEmptyInventory();
  nextInventory.metadata = Object.assign({}, inventory.metadata, { updatedAt: new Date().toISOString() });
  nextInventory.manual = normalizeManual(inventory.manual);
  nextInventory.notes = normalizeNotes(inventory.notes);
  nextInventory.imports = normalizeImports(inventory.imports);
  delete nextInventory.imports[sourceType];

  return {
    removed: true,
    inventory: buildInventoryState(nextInventory),
  };
}

function applySnapshotToInventory(inventory, snapshot) {
  const nextInventory = createEmptyInventory();
  nextInventory.metadata = Object.assign({}, inventory.metadata, { updatedAt: snapshot.importedAt || new Date().toISOString() });
  nextInventory.manual = normalizeManual(inventory.manual);
  nextInventory.notes = normalizeNotes(inventory.notes);
  nextInventory.imports = normalizeImports(inventory.imports);
  nextInventory.imports[snapshot.sourceType] = snapshot;
  return buildInventoryState(nextInventory);
}

function buildImportResult(previousInventory, nextInventory, snapshot, mode) {
  const changes = {};

  ENTITY_TYPES.forEach((entityType) => {
    changes[entityType] = diffEntityCollection(previousInventory[entityType] || [], nextInventory[entityType] || [], entityType);
  });

  return {
    mode,
    snapshot: summarizeSnapshot(snapshot),
    summary: buildInventorySummary(nextInventory),
    changes,
    warnings: uniqueIssues(
      arrayify(snapshot.warnings)
        .concat(arrayify(snapshot.unsupportedSections))
        .concat(collectInventoryWarnings(nextInventory)),
    ),
    conflicts: uniqueIssues(arrayify(snapshot.conflicts).concat(collectInventoryConflicts(nextInventory))),
    entities: {
      networks: nextInventory.networks,
      hosts: nextInventory.hosts,
      dnsRecords: nextInventory.dnsRecords,
      firewallRules: nextInventory.firewallRules,
      websites: nextInventory.websites,
      relationships: nextInventory.relationships,
    },
  };
}

function buildInventorySummary(inventory) {
  const activeSources = {};

  Object.keys(inventory.imports).forEach((sourceType) => {
    const snapshot = inventory.imports[sourceType];
    activeSources[sourceType] = summarizeSnapshot(snapshot);
  });

  return {
    counts: {
      networks: inventory.networks.length,
      hosts: inventory.hosts.length,
      dnsRecords: inventory.dnsRecords.length,
      firewallRules: inventory.firewallRules.length,
      websites: inventory.websites.length,
      relationships: inventory.relationships.length,
    },
    activeSources,
    updatedAt: inventory.metadata.updatedAt || null,
    warnings: collectInventoryWarnings(inventory),
    conflicts: collectInventoryConflicts(inventory),
  };
}

function summarizeSnapshot(snapshot) {
  return {
    sourceType: snapshot.sourceType,
    fileName: snapshot.fileName,
    importedAt: snapshot.importedAt,
    counts: snapshot.counts,
    warnings: snapshot.warnings,
    conflicts: snapshot.conflicts,
    unsupportedSections: snapshot.unsupportedSections,
    meta: snapshot.meta,
  };
}

function collectInventoryWarnings(inventory) {
  return inventory.relationships
    .filter((relationship) => relationship.status === 'warning')
    .map((relationship) => normalizeIssue({
      code: relationship.relationshipType,
      severity: 'warning',
      message: relationship.detail || `Unresolved relationship: ${relationship.relationshipType}`,
      target: relationship.unresolvedTarget || relationship.fromId,
    }));
}

function collectInventoryConflicts(inventory) {
  return inventory.hosts
    .filter((host) => host.ipAddresses.length > 1)
    .map((host) => normalizeIssue({
      code: 'host-multiple-ip-addresses',
      severity: 'conflict',
      message: `${host.hostname || host.fqdn || host.id} resolves to multiple IP addresses.`,
      target: host.id,
    }));
}

function diffEntityCollection(previousItems, nextItems, entityType) {
  const previousMap = new Map(previousItems.map((item) => [item.id, item]));
  const nextMap = new Map(nextItems.map((item) => [item.id, item]));
  const created = [];
  const updated = [];
  const unchanged = [];
  const removed = [];

  nextItems.forEach((item) => {
    if (!previousMap.has(item.id)) {
      created.push(summarizeChangeItem(item, entityType));
      return;
    }

    if (serializeComparable(previousMap.get(item.id)) === serializeComparable(item)) {
      unchanged.push(summarizeChangeItem(item, entityType));
      return;
    }

    updated.push(summarizeChangeItem(item, entityType));
  });

  previousItems.forEach((item) => {
    if (!nextMap.has(item.id)) {
      removed.push(summarizeChangeItem(item, entityType));
    }
  });

  return {
    counts: {
      created: created.length,
      updated: updated.length,
      unchanged: unchanged.length,
      removed: removed.length,
    },
    created,
    updated,
    unchanged,
    removed,
  };
}

function summarizeChangeItem(item, entityType) {
  return {
    id: item.id,
    entityType,
    label: resolveEntityLabel(item, entityType),
    detail: resolveEntityDetail(item, entityType),
  };
}

function resolveEntityLabel(item, entityType) {
  if (entityType === 'relationships') {
    return `${item.relationshipType} (${item.status})`;
  }
  return item.name || item.hostname || item.externalHostname || item.fqdn || item.description || item.id;
}

function resolveEntityDetail(item, entityType) {
  if (entityType === 'networks') {
    return item.cidr || item.key;
  }
  if (entityType === 'hosts') {
    return arrayify(item.ipAddresses).join(', ') || item.fqdn || item.key;
  }
  if (entityType === 'dnsRecords') {
    return `${item.type} -> ${item.value || item.target || ''}`;
  }
  if (entityType === 'firewallRules') {
    return `${item.action || item.type || ''} ${arrayify(item.interfaceNames).join(', ')}`.trim();
  }
  if (entityType === 'websites') {
    return arrayify(item.upstreamTargets).join(', ') || item.classification;
  }
  if (entityType === 'relationships') {
    return item.detail || item.unresolvedTarget || '';
  }
  return '';
}

async function parseImportSnapshot(payload) {
  const importedAt = new Date().toISOString();

  if (payload.sourceType === 'opnsense') {
    return parseOpnSenseImport(payload, importedAt);
  }

  if (payload.sourceType === 'windows-dns') {
    return parseWindowsDnsImport(payload, importedAt);
  }

  if (payload.sourceType === 'nginx') {
    return parseNginxImport(payload, importedAt);
  }

  throw new Error('Unsupported import source type.');
}

function normalizeImportPayload(payload) {
  const sourceType = normalizeText(payload && payload.sourceType);
  const fileName = normalizeText(payload && payload.fileName);
  const content = typeof (payload && payload.content) === 'string' ? payload.content : '';
  const sourceMeta = SUPPORTED_IMPORT_SOURCES.find((source) => source.sourceType === sourceType);

  if (!sourceMeta) {
    throw new Error('Unsupported import source type.');
  }

  if (!fileName) {
    throw new Error('File name is required.');
  }

  if (!content.trim()) {
    throw new Error('Import content is required.');
  }

  const size = Buffer.byteLength(content, 'utf8');
  if (size > sourceMeta.maxBytes) {
    throw new Error(`${sourceMeta.label} imports are limited to ${sourceMeta.maxBytes} bytes.`);
  }

  return {
    sourceType,
    fileName,
    content,
    size,
  };
}

async function parseOpnSenseImport(payload, importedAt) {
  try {
    const parsed = await parseStringPromise(payload.content, { explicitArray: false, trim: true });
    const root = parsed && parsed.opnsense;

    if (!root) {
      throw new Error('Missing opnsense root node.');
    }

    const interfaces = parseOpnSenseInterfaces(root.interfaces || {});
    const reservations = parseOpnSenseDhcp(root.dhcpd || {}, interfaces);
    const firewallRules = parseOpnSenseFirewallRules(root.filter || {});

    return {
      sourceType: payload.sourceType,
      fileName: payload.fileName,
      importedAt,
      counts: {
        networks: interfaces.length,
        hosts: reservations.length,
        firewallRules: firewallRules.rules.length,
      },
      warnings: firewallRules.warnings,
      conflicts: [],
      unsupportedSections: [],
      entities: {
        networks: interfaces,
        hosts: reservations,
        dnsRecords: [],
        firewallRules: firewallRules.rules,
        websites: [],
      },
      meta: {
        systemHostname: normalizeText(root.system && root.system.hostname),
        systemDomain: normalizeText(root.system && root.system.domain),
      },
    };
  } catch (error) {
    throw new Error(`Failed to parse OPNSense import: ${sanitizeParserError(error.message)}`);
  }
}

function parseOpnSenseInterfaces(interfacesNode) {
  return Object.keys(interfacesNode || {})
    .map((interfaceName) => {
      const node = interfacesNode[interfaceName];

      if (!node || typeof node !== 'object') {
        return null;
      }

      const ipAddress = normalizeText(node.ipaddr);
      const subnet = normalizeText(node.subnet);
      const cidr = ipAddress && subnet ? normalizeNetworkCidr(ipAddress, subnet) : '';

      if (!cidr) {
        return null;
      }

      return {
        id: makeEntityId('network', `${cidr}|${interfaceName}`),
        sourceKey: interfaceName,
        interfaceName,
        interfaceDescription: normalizeText(node.descr),
        name: normalizeText(node.descr) || interfaceName,
        cidr,
        ipAddress,
        gateway: normalizeText(node.gateway),
        deviceName: normalizeText(node.if),
      };
    })
    .filter(Boolean);
}

function parseOpnSenseDhcp(dhcpNode, interfaces) {
  return Object.keys(dhcpNode || {})
    .flatMap((interfaceName) => {
      const section = dhcpNode[interfaceName];
      const matchingInterface = interfaces.find((network) => network.interfaceName === interfaceName);

      return arrayify(section && section.staticmap).map((staticMap, index) => ({
        id: makeEntityId('host', `${interfaceName}|${staticMap && staticMap.hostname}|${staticMap && staticMap.ipaddr}|${index}`),
        sourceKey: `${interfaceName}:${index}`,
        hostname: normalizeText(staticMap && staticMap.hostname),
        fqdn: buildDnsName(normalizeText(staticMap && staticMap.hostname), normalizeText(staticMap && staticMap.domain)),
        description: normalizeText(staticMap && staticMap.descr),
        ipAddress: normalizeText(staticMap && staticMap.ipaddr),
        macAddress: normalizeText(staticMap && staticMap.mac),
        networkKey: matchingInterface ? normalizeNetworkKey(matchingInterface.cidr, matchingInterface.name, matchingInterface.interfaceName) : '',
      }));
    })
    .filter((reservation) => reservation.ipAddress || reservation.hostname);
}

function parseOpnSenseFirewallRules(filterNode) {
  const warnings = [];

  const rules = arrayify(filterNode && filterNode.rule)
    .map((ruleNode, index) => {
      if (!ruleNode || typeof ruleNode !== 'object') {
        return null;
      }

      const source = parseFirewallEndpoint(ruleNode.source);
      const destination = parseFirewallEndpoint(ruleNode.destination);
      const interfaces = normalizeCsv(ruleNode.interface);

      [source, destination].forEach((endpoint) => {
        if (endpoint.kind === 'network' && !isRecognizedFirewallReference(endpoint.value)) {
          warnings.push(normalizeIssue({
            code: 'opnsense-unresolved-reference',
            severity: 'warning',
            message: `Firewall rule references an unresolved value: ${endpoint.value}`,
            target: endpoint.value,
          }));
        }
      });

      return {
        id: makeEntityId('firewall-rule', `${ruleNode.uuid || index}|${ruleNode.descr || ''}`),
        sourceKey: normalizeText(ruleNode.uuid) || String(index),
        signature: normalizeText(`${ruleNode.type}|${interfaces.join(',')}|${source.value}|${destination.value}|${normalizeText(ruleNode.protocol)}|${normalizeText(destination.port)}`),
        description: normalizeText(ruleNode.descr),
        action: normalizeText(ruleNode.type),
        protocol: normalizeText(ruleNode.protocol || ruleNode.ipprotocol),
        direction: normalizeText(ruleNode.direction),
        interfaceNames: interfaces,
        categories: normalizeCsv(ruleNode.category),
        source,
        destination,
        log: ruleNode.log === '1',
      };
    })
    .filter(Boolean);

  return { rules, warnings };
}

function parseFirewallEndpoint(node) {
  const endpoint = node && typeof node === 'object' ? node : {};

  if (endpoint.any === '1') {
    return { kind: 'any', value: 'any', port: normalizeText(endpoint.port) };
  }

  if (endpoint.network === '(self)') {
    return { kind: 'self', value: '(self)', port: normalizeText(endpoint.port) };
  }

  if (endpoint.address) {
    return { kind: 'address', value: normalizeText(endpoint.address), port: normalizeText(endpoint.port) };
  }

  if (endpoint.network) {
    return { kind: 'network', value: normalizeText(endpoint.network), port: normalizeText(endpoint.port) };
  }

  return { kind: 'network', value: 'unknown', port: normalizeText(endpoint.port) };
}

function isRecognizedFirewallReference(value) {
  const normalized = normalizeText(value);
  return !normalized || normalized === '(self)' || isCidr(normalized) || isIpAddress(normalized) || normalized.includes(',') || normalized.includes(' ') || normalized === 'any';
}

async function parseWindowsDnsImport(payload, importedAt) {
  try {
    const zone = detectDnsZone(payload.content);
    const warnings = [];
    const dnsRecords = [];
    const hostMap = new Map();
    let previousLabel = '';
    let inSoa = false;

    payload.content.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith(';')) {
        return;
      }

      if (inSoa) {
        if (trimmed.includes(')')) {
          inSoa = false;
        }
        return;
      }

      const omittedLabel = /^\s/.test(line);
      const tokens = trimmed.split(/\s+/);
      let label = omittedLabel ? previousLabel : tokens.shift();
      let ttl = '';

      while (tokens.length && (isNumeric(tokens[0]) || isDnsClass(tokens[0]))) {
        if (isNumeric(tokens[0])) {
          ttl = tokens.shift();
          continue;
        }
        tokens.shift();
      }

      const type = normalizeText(tokens.shift()).toUpperCase();
      if (!type) {
        return;
      }

      label = label || previousLabel;
      previousLabel = label;

      if (type === 'SOA') {
        inSoa = !trimmed.includes(')');
        return;
      }

      const fqdn = qualifyDnsName(label, zone);
      const target = tokens.join(' ');

      if (type === 'A') {
        const value = normalizeText(tokens[0]);
        const id = makeEntityId('dns-record', `${fqdn}|A|${value}`);
        dnsRecords.push({ id, fqdn, label, ttl, type: 'A', value });
        const hostKey = normalizeHostKey(fqdn, extractHostLabel(fqdn), value, fqdn);
        const currentHost = hostMap.get(hostKey) || {
          id: makeEntityId('host', hostKey),
          sourceKey: fqdn,
          hostname: extractHostLabel(fqdn),
          fqdn,
          ipAddress: value,
        };
        hostMap.set(hostKey, currentHost);
        return;
      }

      if (type === 'CNAME') {
        dnsRecords.push({
          id: makeEntityId('dns-record', `${fqdn}|CNAME|${qualifyDnsName(tokens[0], zone)}`),
          fqdn,
          label,
          ttl,
          type: 'CNAME',
          target: qualifyDnsName(tokens[0], zone),
        });
        return;
      }

      if (type === 'SRV') {
        dnsRecords.push({
          id: makeEntityId('dns-record', `${fqdn}|SRV|${target}`),
          fqdn,
          label,
          ttl,
          type: 'SRV',
          priority: normalizeText(tokens[0]),
          weight: normalizeText(tokens[1]),
          port: normalizeText(tokens[2]),
          target: qualifyDnsName(tokens[3], zone),
        });
        return;
      }

      if (type === 'NS') {
        dnsRecords.push({
          id: makeEntityId('dns-record', `${fqdn}|NS|${qualifyDnsName(tokens[0], zone)}`),
          fqdn,
          label,
          ttl,
          type: 'NS',
          target: qualifyDnsName(tokens[0], zone),
        });
        return;
      }

      warnings.push(normalizeIssue({
        code: 'windows-dns-unsupported-record-type',
        severity: 'warning',
        message: `Skipped unsupported DNS record type ${type}.`,
        target: fqdn,
      }));
    });

    return {
      sourceType: payload.sourceType,
      fileName: payload.fileName,
      importedAt,
      counts: {
        dnsRecords: dnsRecords.length,
        hosts: hostMap.size,
      },
      warnings,
      conflicts: [],
      unsupportedSections: [],
      entities: {
        networks: [],
        hosts: Array.from(hostMap.values()),
        dnsRecords,
        firewallRules: [],
        websites: [],
      },
      meta: {
        zone,
      },
    };
  } catch (error) {
    throw new Error(`Failed to parse Windows DNS import: ${sanitizeParserError(error.message)}`);
  }
}

function detectDnsZone(content) {
  const commentMatch = content.match(/zone\s+([a-z0-9.-]+)\./i);
  if (commentMatch) {
    return normalizeFqdn(commentMatch[1]);
  }

  const soaMatch = content.match(/^@\s+(?:IN\s+)?SOA\s+([a-z0-9.-]+)\./im);
  if (soaMatch) {
    const host = normalizeFqdn(soaMatch[1]);
    return host.split('.').slice(1).join('.');
  }

  return '';
}

async function parseNginxImport(payload, importedAt) {
  try {
    const warnings = [];
    const blocks = extractNginxServerBlocks(payload.content);
    const websites = mergeNginxWebsites(blocks, warnings);

    return {
      sourceType: payload.sourceType,
      fileName: payload.fileName,
      importedAt,
      counts: {
        websites: websites.length,
      },
      warnings,
      conflicts: [],
      unsupportedSections: [],
      entities: {
        networks: [],
        hosts: [],
        dnsRecords: [],
        firewallRules: [],
        websites,
      },
      meta: {
        blockCount: blocks.length,
      },
    };
  } catch (error) {
    throw new Error(`Failed to parse NGINX import: ${sanitizeParserError(error.message)}`);
  }
}

function extractNginxServerBlocks(content) {
  const blocks = [];
  const lines = content.split(/\r?\n/);
  let depth = 0;
  let current = [];
  let inServer = false;

  lines.forEach((line) => {
    const trimmed = line.trim();
    const opens = countChar(line, '{');
    const closes = countChar(line, '}');

    if (!inServer && /^server\s*\{/.test(trimmed)) {
      inServer = true;
      depth = opens - closes;
      current = [line];
      if (depth === 0) {
        blocks.push(current.join('\n'));
        current = [];
        inServer = false;
      }
      return;
    }

    if (inServer) {
      current.push(line);
      depth += opens - closes;
      if (depth === 0) {
        blocks.push(current.join('\n'));
        current = [];
        inServer = false;
      }
    }
  });

  return blocks;
}

function mergeNginxWebsites(blocks, warnings) {
  const websites = new Map();

  blocks.forEach((block, index) => {
    const serverNames = [];
    const listeners = new Set();
    const upstreamTargets = new Set();
    const redirects = [];

    block.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        return;
      }

      const directive = parseNginxDirective(trimmed);
      if (!directive) {
        return;
      }

      if (directive.name === 'server_name') {
        directive.value.split(/\s+/).filter(Boolean).forEach((name) => serverNames.push(name));
      }

      if (directive.name === 'listen') {
        const port = extractListenPort(directive.value);
        if (port) {
          listeners.add(port);
        }
      }

      if (directive.name === 'proxy_pass') {
        upstreamTargets.add(normalizeText(directive.value));
      }

      if (directive.name === 'return') {
        redirects.push(normalizeText(directive.value));
      }
    });

    const classification = upstreamTargets.size ? 'proxy' : redirects.length ? 'redirect' : 'unresolved';
    const targets = Array.from(upstreamTargets);
    const serverNameList = serverNames.length ? serverNames : [`server-block-${index + 1}`];

    serverNameList.forEach((serverName) => {
      if (serverName === '_' || serverName.includes('$')) {
        warnings.push(normalizeIssue({
          code: 'nginx-unresolved-server-name',
          severity: 'warning',
          message: `Skipped unresolved server_name ${serverName}.`,
          target: serverName,
        }));
        return;
      }

      const key = `${normalizeFqdn(serverName)}|${targets.join(',')}|${classification}`;
      const current = websites.get(key) || {
        id: makeEntityId('website', key),
        externalHostname: normalizeFqdn(serverName),
        classification,
        listeners: [],
        upstreamTargets: [],
        redirects: [],
        sourceBlocks: [],
      };

      current.listeners = uniqueStrings(current.listeners.concat(Array.from(listeners)));
      current.upstreamTargets = uniqueStrings(current.upstreamTargets.concat(targets));
      current.redirects = uniqueStrings(current.redirects.concat(redirects));
      current.sourceBlocks = uniqueStrings(current.sourceBlocks.concat([`server-${index + 1}`]));

      current.upstreamTargets.forEach((target) => {
        const parsedTarget = parseUpstreamTarget(target);
        if (!parsedTarget.host) {
          warnings.push(normalizeIssue({
            code: 'nginx-unresolved-upstream',
            severity: 'warning',
            message: `Unable to normalize upstream target ${target}.`,
            target,
          }));
        }
      });

      websites.set(key, current);
    });
  });

  return Array.from(websites.values());
}

function parseNginxDirective(line) {
  const sanitized = normalizeText(line.replace(/\s+#.*$/, ''));
  const match = sanitized.match(/^([a-zA-Z_]+)\s+(.+?);$/);
  if (!match) {
    return null;
  }
  return { name: match[1], value: match[2] };
}

function extractListenPort(value) {
  const match = value.match(/(?:\[::\]:)?(\d{2,5})/);
  return match ? match[1] : '';
}

function parseUpstreamTarget(target) {
  const normalized = normalizeText(target);
  try {
    const url = new URL(normalized);
    return { raw: normalized, host: normalizeFqdn(url.hostname), protocol: url.protocol.replace(':', '') };
  } catch {
    if (normalized.startsWith('http://') || normalized.startsWith('https://')) {
      return { raw: normalized, host: '', protocol: '' };
    }

    if (isIpAddress(normalized)) {
      return { raw: normalized, host: normalized, protocol: '' };
    }

    return { raw: normalized, host: normalizeFqdn(normalized), protocol: '' };
  }
}

function updateEntityNote(inventory, entityType, entityId, note) {
  const noteTargetMap = {
    network: 'networks',
    host: 'hosts',
    dnsRecord: 'dnsRecords',
    firewallRule: 'firewallRules',
    website: 'websites',
  };

  if (!noteTargetMap[entityType]) {
    throw new Error('Unsupported note entity type.');
  }

  const exists = arrayify(inventory[noteTargetMap[entityType]]).some((entity) => entity.id === entityId);
  if (!exists) {
    throw new Error('Entity not found.');
  }

  const nextInventory = createEmptyInventory();
  nextInventory.metadata = Object.assign({}, inventory.metadata, { updatedAt: new Date().toISOString() });
  nextInventory.manual = normalizeManual(inventory.manual);
  nextInventory.imports = normalizeImports(inventory.imports);
  nextInventory.notes = normalizeNotes(inventory.notes);

  if (!nextInventory.notes[entityType]) {
    nextInventory.notes[entityType] = {};
  }

  if (normalizeText(note)) {
    nextInventory.notes[entityType][entityId] = normalizeText(note);
  } else {
    delete nextInventory.notes[entityType][entityId];
  }

  return buildInventoryState(nextInventory);
}

function getSupportedImportSources() {
  return SUPPORTED_IMPORT_SOURCES;
}

function serializeComparable(value) {
  return JSON.stringify(sortObjectDeep(value));
}

function sortObjectDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortObjectDeep);
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.keys(value)
    .sort()
    .reduce((result, key) => {
      result[key] = sortObjectDeep(value[key]);
      return result;
    }, {});
}

function normalizeIssue(issue) {
  if (typeof issue === 'string') {
    return { code: 'message', severity: 'warning', message: issue, target: '' };
  }

  return {
    code: normalizeText(issue && issue.code) || 'message',
    severity: normalizeText(issue && issue.severity) || 'warning',
    message: normalizeText(issue && issue.message),
    target: normalizeText(issue && issue.target),
  };
}

function uniqueIssues(issues) {
  const seen = new Set();
  return arrayify(issues)
    .map(normalizeIssue)
    .filter((issue) => {
      const key = `${issue.code}|${issue.severity}|${issue.message}|${issue.target}`;
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return Boolean(issue.message);
    });
}

function getEntityNote(notes, entityType, entityId) {
  return normalizeText(notes && notes[entityType] && notes[entityType][entityId]);
}

function findNetworkIdByContribution(networks, networkKey, ipAddress) {
  const byKey = networks.find((network) => network.key === networkKey);
  if (byKey) {
    return byKey.id;
  }
  const byIp = networks.find((network) => cidrContains(network.cidr, ipAddress));
  return byIp ? byIp.id : '';
}

function normalizeNetworkKey(cidr, name, fallback) {
  if (normalizeText(cidr)) {
    return `cidr:${normalizeText(cidr)}`;
  }
  if (normalizeText(name)) {
    return `name:${slugify(name)}`;
  }
  return `key:${slugify(fallback)}`;
}

function normalizeHostKey(fqdn, hostname, ipAddress, fallback) {
  if (normalizeFqdn(fqdn)) {
    return `fqdn:${normalizeFqdn(fqdn)}`;
  }
  if (normalizeText(hostname)) {
    return `host:${slugify(hostname)}`;
  }
  if (normalizeText(ipAddress)) {
    return `ip:${normalizeText(ipAddress).replace('/32', '')}`;
  }
  return `key:${slugify(fallback)}`;
}

function resolveEntityTarget(source) {
  return source.name || source.hostname || source.fqdn || source.id;
}

function sortByNameThenKey(left, right) {
  return `${resolveEntityTarget(left)}:${left.key || left.id}`.localeCompare(`${resolveEntityTarget(right)}:${right.key || right.id}`);
}

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeFqdn(value) {
  return normalizeText(value).replace(/\.$/, '').toLowerCase();
}

function buildDnsName(hostname, domain) {
  const normalizedHost = normalizeText(hostname);
  const normalizedDomain = normalizeFqdn(domain);
  if (!normalizedHost) {
    return normalizedDomain;
  }
  if (!normalizedDomain) {
    return normalizeFqdn(normalizedHost);
  }
  return normalizeFqdn(`${normalizedHost}.${normalizedDomain}`);
}

function qualifyDnsName(value, zone) {
  const normalized = normalizeText(value);
  const normalizedZone = normalizeFqdn(zone);

  if (!normalized || normalized === '@') {
    return normalizedZone;
  }

  if (normalized.endsWith('.')) {
    return normalizeFqdn(normalized);
  }

  if (!normalizedZone) {
    return normalizeFqdn(normalized);
  }

  return normalizeFqdn(`${normalized}.${normalizedZone}`);
}

function extractHostLabel(fqdn) {
  const normalized = normalizeFqdn(fqdn);
  return normalized.split('.')[0] || normalized;
}

function uniqueStrings(values) {
  return Array.from(new Set(arrayify(values).map(normalizeText).filter(Boolean))).sort();
}

function normalizeCsv(value) {
  return normalizeText(value)
    .split(',')
    .map((item) => normalizeText(item))
    .filter(Boolean);
}

function arrayify(value) {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function pickPreferredText(...values) {
  return values.map(normalizeText).find(Boolean) || '';
}

function slugify(value) {
  return normalizeText(String(value || ''))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function makeEntityId(entityType, key) {
  return `${entityType}:${createHash('sha1').update(String(key || entityType)).digest('hex').slice(0, 12)}`;
}

function sanitizeParserError(message) {
  return normalizeText(message).replace(/\s+/g, ' ');
}

function isNumeric(value) {
  return /^\d+$/.test(String(value || ''));
}

function isDnsClass(value) {
  return ['IN', 'CH', 'HS'].includes(String(value || '').toUpperCase());
}

function isIpAddress(value) {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(normalizeText(value).replace('/32', ''));
}

function isCidr(value) {
  return /^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(normalizeText(value));
}

function cidrContains(cidr, ipAddress) {
  if (!isCidr(cidr) || !isIpAddress(ipAddress)) {
    return false;
  }

  const [networkIp, prefixLength] = cidr.split('/');
  const mask = Number(prefixLength);
  const networkBits = ipToLong(networkIp);
  const ipBits = ipToLong(ipAddress);
  const maskBits = mask === 0 ? 0 : (~0 << (32 - mask)) >>> 0;
  return (networkBits & maskBits) === (ipBits & maskBits);
}

function normalizeNetworkCidr(ipAddress, subnet) {
  if (!isIpAddress(ipAddress) || !isNumeric(subnet)) {
    return '';
  }
  const mask = Number(subnet);
  const ipBits = ipToLong(ipAddress);
  const maskBits = mask === 0 ? 0 : (~0 << (32 - mask)) >>> 0;
  const networkBits = ipBits & maskBits;
  return `${longToIp(networkBits)}/${mask}`;
}

function ipToLong(ipAddress) {
  return normalizeText(ipAddress)
    .replace('/32', '')
    .split('.')
    .reduce((value, part) => ((value << 8) + Number(part)) >>> 0, 0);
}

function longToIp(value) {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}

function countChar(value, char) {
  return (String(value || '').match(new RegExp(`\\${char}`, 'g')) || []).length;
}

function capitalize(value) {
  const normalized = normalizeText(value);
  return normalized ? normalized[0].toUpperCase() + normalized.slice(1) : '';
}

module.exports = {
  SUPPORTED_IMPORT_SOURCES,
  createEmptyInventory,
  normalizeInventoryData,
  buildInventoryState,
  buildInventorySummary,
  previewImport,
  applyImport,
  removeImportSource,
  updateEntityNote,
  getSupportedImportSources,
  serializeComparable,
  _private: {
    parseOpnSenseImport,
    parseWindowsDnsImport,
    parseNginxImport,
    detectDnsZone,
    extractNginxServerBlocks,
    mergeNginxWebsites,
    diffEntityCollection,
    normalizeImportPayload,
    cidrContains,
  },
};
