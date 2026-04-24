function createRes() {
  const res = {
    statusCode: 200,
    body: undefined,
  };
  res.status = jest.fn(code => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn(payload => {
    res.body = payload;
    return res;
  });
  return res;
}

describe('controllers', () => {
  afterEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  test('inventory controller: list/get/create/update/delete (success + 404 + 500)', () => {
    const inventoryService = {
      listNetworks: jest.fn(() => [{ id: 1 }]),
      getNetwork: jest.fn(id => (id === '1' ? { id: 1 } : null)),
      createNetwork: jest.fn(payload => ({ id: 123, ...payload })),
      updateNetwork: jest.fn((id, patch) => (id === '1' ? { id: 1, ...patch } : null)),
      deleteNetwork: jest.fn(id => id === '1'),
      getSummary: jest.fn(() => ({ counts: { networks: 1 } })),
      getRelationships: jest.fn(() => ({ relationships: [] })),
      getImportSources: jest.fn(() => [{ sourceType: 'windows-dns' }]),
      previewImport: jest.fn(async () => ({ mode: 'preview' })),
      applyImport: jest.fn(async () => ({ mode: 'apply' })),
      deleteImportSource: jest.fn(sourceType => sourceType === 'windows-dns'),
      updateNote: jest.fn(payload => ({ hosts: [{ id: payload.entityId, note: payload.note }] })),
    };

    jest.doMock('../src/services', () => ({ inventory: inventoryService }));
    const controller = require('../src/controllers/inventory');

    // listNetworks success
    {
      const req = {};
      const res = createRes();
      controller.listNetworks(req, res);
      expect(inventoryService.listNetworks).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({ success: true, data: [{ id: 1 }] });
    }

    // getNetwork success
    {
      const req = { params: { id: '1' } };
      const res = createRes();
      controller.getNetwork(req, res);
      expect(inventoryService.getNetwork).toHaveBeenCalledWith('1');
      expect(res.json).toHaveBeenCalledWith({ success: true, data: { id: 1 } });
    }

    // getNetwork 404
    {
      const req = { params: { id: 'nope' } };
      const res = createRes();
      controller.getNetwork(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ success: false, error: 'Not found' });
    }

    // createNetwork uses body fallback
    {
      const req = { body: { name: 'net' } };
      const res = createRes();
      controller.createNetwork(req, res);
      expect(inventoryService.createNetwork).toHaveBeenCalledWith({ name: 'net' });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.body.success).toBe(true);
    }

    // updateNetwork 404
    {
      const req = { params: { id: 'nope' }, body: { name: 'x' } };
      const res = createRes();
      controller.updateNetwork(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
    }

    // deleteNetwork success
    {
      const req = { params: { id: '1' } };
      const res = createRes();
      controller.deleteNetwork(req, res);
      expect(inventoryService.deleteNetwork).toHaveBeenCalledWith('1');
      expect(res.json).toHaveBeenCalledWith({ success: true });
    }

    // listNetworks 500
    {
      inventoryService.listNetworks.mockImplementationOnce(() => {
        throw new Error('boom');
      });
      const req = {};
      const res = createRes();
      controller.listNetworks(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body).toEqual({ success: false, error: 'boom' });
    }
  });

  test('inventory controller: summary, relationships, imports, and notes', async () => {
    const inventoryService = {
      getSummary: jest.fn(() => ({ counts: { networks: 1 } })),
      getRelationships: jest.fn(() => ({ relationships: [] })),
      getImportSources: jest.fn(() => [{ sourceType: 'windows-dns' }]),
      previewImport: jest.fn(async () => ({ mode: 'preview' })),
      applyImport: jest.fn(async () => ({ mode: 'apply' })),
      deleteImportSource: jest.fn(sourceType => sourceType === 'windows-dns'),
      updateNote: jest.fn(payload => ({ hosts: [{ id: payload.entityId, note: payload.note }] })),
    };

    jest.doMock('../src/services', () => ({ inventory: inventoryService }));
    const controller = require('../src/controllers/inventory');

    {
      const req = {};
      const res = createRes();
      controller.getSummary(req, res);
      expect(res.body).toEqual({ success: true, data: { counts: { networks: 1 } } });
    }

    {
      const req = {};
      const res = createRes();
      controller.getRelationships(req, res);
      expect(res.body).toEqual({ success: true, data: { relationships: [] } });
    }

    {
      const req = {};
      const res = createRes();
      controller.getImportSources(req, res);
      expect(res.body).toEqual({ success: true, data: [{ sourceType: 'windows-dns' }] });
    }

    {
      const req = { body: { sourceType: 'windows-dns' } };
      const res = createRes();
      await controller.previewImport(req, res);
      expect(inventoryService.previewImport).toHaveBeenCalledWith({ sourceType: 'windows-dns' });
      expect(res.body).toEqual({ success: true, data: { mode: 'preview' } });
    }

    {
      const req = { body: { sourceType: 'windows-dns' } };
      const res = createRes();
      await controller.applyImport(req, res);
      expect(inventoryService.applyImport).toHaveBeenCalledWith({ sourceType: 'windows-dns' });
      expect(res.body).toEqual({ success: true, data: { mode: 'apply' } });
    }

    {
      const req = { params: { sourceType: 'windows-dns' } };
      const res = createRes();
      controller.deleteImportSource(req, res);
      expect(res.body).toEqual({ success: true });
    }

    {
      const req = { params: { sourceType: 'nginx' } };
      const res = createRes();
      controller.deleteImportSource(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
    }

    {
      const req = { body: { entityType: 'host', entityId: 'host-1', note: 'Important' } };
      const res = createRes();
      controller.updateNote(req, res);
      expect(res.body.success).toBe(true);
    }

    {
      inventoryService.updateNote.mockImplementationOnce(() => {
        throw new Error('Entity not found.');
      });
      const req = { body: { entityType: 'host', entityId: 'missing', note: 'x' } };
      const res = createRes();
      controller.updateNote(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
    }
  });

  test('github controller: getPRs/getPRDiff success + 500', async () => {
    const githubService = {
      getPullRequests: jest.fn(async () => [{ number: 1 }]),
      getPullRequestDiff: jest.fn(async () => ({ prNumber: 1, fileDiffs: [] })),
    };

    jest.doMock('../src/services', () => ({ github: githubService }));
    const controller = require('../src/controllers/github');

    // getPRs success
    {
      const req = { query: { owner: 'o', repo: 'r' } };
      const res = createRes();
      await controller.getPRs(req, res);
      expect(githubService.getPullRequests).toHaveBeenCalledWith('o', 'r');
      expect(res.body.success).toBe(true);
    }

    // getPRDiff success
    {
      const req = { query: { owner: 'o', repo: 'r', prNumber: '12' } };
      const res = createRes();
      await controller.getPRDiff(req, res);
      expect(githubService.getPullRequestDiff).toHaveBeenCalledWith('o', 'r', '12');
      expect(res.body.success).toBe(true);
    }

    // 500 branch
    {
      githubService.getPullRequests.mockRejectedValueOnce(new Error('nope'));
      const req = { query: { owner: 'o', repo: 'r' } };
      const res = createRes();
      await controller.getPRs(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body).toEqual({ success: false, error: 'nope' });
    }
  });

  test('gitlab controller: missing username, success, and error paths', async () => {
    const gitlabService = {
      getUsers: jest.fn(async () => [{ username: 'u' }]),
      getPipelineStatuses: jest.fn(async () => ({ ok: true })),
      createAutoMergeRequests: jest.fn(async () => ({ created: 1 })),
      getAssignedMergeRequests: jest.fn(async () => [{ id: 1 }]),
      getMergeRequestDiff: jest.fn(async () => ({ projectId: '1', mrIid: '2', fileDiffs: { 'a.txt': 'diff' } })),
    };

    jest.doMock('../src/services', () => ({ gitlab: gitlabService }));
    const controller = require('../src/controllers/gitlab');

    // missing username (branch)
    {
      const req = { query: {} };
      const res = createRes();
      await controller.getAssignedMergeRequests(req, res);
      expect(res.body).toEqual({ success: false, error: 'Missing username' });
      expect(gitlabService.getAssignedMergeRequests).not.toHaveBeenCalled();
    }

    // success path
    {
      const req = { query: { username: 'me' } };
      const res = createRes();
      await controller.getAssignedMergeRequests(req, res);
      expect(res.body.success).toBe(true);
    }

    // getUsers error path (returns res.json without status)
    {
      gitlabService.getUsers.mockRejectedValueOnce(new Error('bad'));
      const req = {};
      const res = createRes();
      await controller.getUsers(req, res);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.body).toEqual({ success: false, error: 'bad' });
    }

    // postAutomerge error path (500)
    {
      gitlabService.createAutoMergeRequests.mockRejectedValueOnce(new Error('oops'));
      const req = {};
      const res = createRes();
      await controller.postAutomerge(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body.error).toBe('oops');
    }

    // getMergeRequestDiff missing params (400)
    {
      const req = { query: { projectId: '1' } };
      const res = createRes();
      await controller.getMergeRequestDiff(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.body.success).toBe(false);
    }

    // getMergeRequestDiff success
    {
      const req = { query: { projectId: '1', mrIid: '2' } };
      const res = createRes();
      await controller.getMergeRequestDiff(req, res);
      expect(gitlabService.getMergeRequestDiff).toHaveBeenCalledWith('1', '2');
      expect(res.body.success).toBe(true);
    }
  });

  test('azure controller: missing params 400, success, and 500', async () => {
    const azureService = {
      getDNSZones: jest.fn(async () => ['zone1']),
      getDNSZoneRecords: jest.fn(async () => ({ data: ['rec'], pageInfo: { next: null } })),
      getResourceGroups: jest.fn(async () => ({ category: 'resourceGroups', resources: [{ name: 'rg-one' }], totalCount: 1 })),
      getWebApps: jest.fn(async () => ({ category: 'webApps', resources: [] })),
      getFunctionApps: jest.fn(async () => ({ category: 'functionApps', resources: [] })),
      getStorageAccounts: jest.fn(async () => ({ category: 'storageAccounts', resources: [] })),
      getServiceBusNamespaces: jest.fn(async () => ({ category: 'serviceBusNamespaces', resources: [] })),
      getApplicationInsightsResources: jest.fn(async () => ({ category: 'applicationInsights', resources: [] })),
    };

    jest.doMock('../src/services', () => ({ azure: azureService }));
    const controller = require('../src/controllers/azure');

    const prev = process.env.AZURE_SUBSCRIPTION_ID;
    process.env.AZURE_SUBSCRIPTION_ID = '';

    // missing subscriptionId
    {
      const req = { query: { resourceGroup: 'rg', zoneName: 'zn' } };
      const res = createRes();
      await controller.getDNSZones_Records(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
    }

    process.env.AZURE_SUBSCRIPTION_ID = 'sub';

    // success
    {
      const req = { query: { resourceGroup: 'rg', zoneName: 'zn', all: 'true' } };
      const res = createRes();
      await controller.getDNSZones_Records(req, res);
      expect(azureService.getDNSZoneRecords).toHaveBeenCalledWith('sub', 'rg', 'zn', 'true');
      expect(res.body.success).toBe(true);
    }

    // 500 branch
    {
      azureService.getDNSZones.mockRejectedValueOnce(new Error('fail'));
      const req = {};
      const res = createRes();
      await controller.getDNSZones(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body.error).toBe('fail');
    }

    // inventory success
    {
      const req = {};
      const res = createRes();
      await controller.getResourceGroups(req, res);
      expect(azureService.getResourceGroups).toHaveBeenCalledTimes(1);
      expect(res.body).toEqual({
        success: true,
        data: { category: 'resourceGroups', resources: [{ name: 'rg-one' }], totalCount: 1 },
      });
    }

    // inventory 500 branch
    {
      azureService.getWebApps.mockRejectedValueOnce(new Error('inventory fail'));
      const req = {};
      const res = createRes();
      await controller.getWebApps(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body.error).toBe('inventory fail');
    }

    process.env.AZURE_SUBSCRIPTION_ID = prev;
  });

  test('m365 controller: success and 500 inventory responses', async () => {
    const m365Service = {
      getUsers: jest.fn(async () => ({ category: 'users', resources: [{ displayName: 'Alpha User' }], totalCount: 1 })),
      getLicenses: jest.fn(async () => ({ category: 'licenses', resources: [] })),
      getDistributionGroups: jest.fn(async () => ({ category: 'distributionGroups', resources: [] })),
      getSharedMailboxes: jest.fn(async () => ({ category: 'sharedMailboxes', resources: [] })),
    };

    jest.doMock('../src/services', () => ({ m365: m365Service }));
    const controller = require('../src/controllers/m365');

    {
      const req = {};
      const res = createRes();
      await controller.getUsers(req, res);
      expect(m365Service.getUsers).toHaveBeenCalledTimes(1);
      expect(res.body).toEqual({
        success: true,
        data: { category: 'users', resources: [{ displayName: 'Alpha User' }], totalCount: 1 },
      });
    }

    {
      m365Service.getSharedMailboxes.mockRejectedValueOnce(new Error('graph failed'));
      const req = {};
      const res = createRes();
      await controller.getSharedMailboxes(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body).toEqual({ success: false, error: 'graph failed' });
    }
  });

  test('namecheap controller: success and 500', async () => {
    const namecheapService = {
      getDomains: jest.fn(async () => ['a.com']),
    };

    jest.doMock('../src/services', () => ({ namecheap: namecheapService }));
    const controller = require('../src/controllers/namecheap');

    {
      const req = {};
      const res = createRes();
      await controller.getDomains(req, res);
      expect(res.body).toEqual({ success: true, data: ['a.com'] });
    }

    {
      namecheapService.getDomains.mockRejectedValueOnce(new Error('down'));
      const req = {};
      const res = createRes();
      await controller.getDomains(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body.error).toBe('down');
    }
  });

  test('wave controller: missing customerId 400, success with page parse, and getCustomers 500', async () => {
    const waveService = {
      getCustomerInvoices: jest.fn(async () => ({ invoices: [{ id: 'i1' }], pageInfo: { page: 2 } })),
      getCustomers: jest.fn(async () => ['c1']),
    };

    jest.doMock('../src/services', () => ({ wave: waveService }));
    const controller = require('../src/controllers/wave');

    // missing customerId
    {
      const req = { params: {}, query: {} };
      const res = createRes();
      await controller.getCustomer_invoices(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
    }

    // success page parse
    {
      const req = { params: { customerId: 'cust' }, query: { page: '2' } };
      const res = createRes();
      await controller.getCustomer_invoices(req, res);
      expect(waveService.getCustomerInvoices).toHaveBeenCalledWith('cust', 2, 5);
      expect(res.body.success).toBe(true);
    }

    // getCustomers 500
    {
      waveService.getCustomers.mockRejectedValueOnce(new Error('err'));
      const req = {};
      const res = createRes();
      await controller.getCustomers(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body.error).toBe('err');
    }
  });

  test('rabbitmq snapshot controller: 200 success and 500 calls next(err)', async () => {
    const collectQueueSnapshot = jest.fn(async () => ({ ok: true }));
    jest.doMock('../src/services/rabbitmq', () => ({ collectQueueSnapshot }));

    const controller = require('../src/controllers/rabbitmq');

    // success
    {
      const req = {};
      const res = createRes();
      const next = jest.fn();
      await controller.getRabbitMQSnapshot(req, res, next);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.body).toEqual({ ok: true });
      expect(next).not.toHaveBeenCalled();
    }

    // error
    {
      collectQueueSnapshot.mockRejectedValueOnce(new Error('secret details'));
      const req = {};
      const res = createRes();
      const next = jest.fn();
      await controller.getRabbitMQSnapshot(req, res, next);
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.body).toEqual({ error: 'Failed to collect RabbitMQ snapshot.' });
      expect(next).toHaveBeenCalledTimes(1);
      expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    }
  });
});
