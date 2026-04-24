jest.mock('axios', () => ({ post: jest.fn() }));

const axios = require('axios');

describe('wave service', () => {
  const prevEnv = process.env;

  afterEach(() => {
    process.env = prevEnv;
    jest.clearAllMocks();
  });

  test('throws when WAVE_API_KEY/WAVE_BUSINESS_ID missing', async () => {
    process.env = {};
    const service = require('../src/services/wave');
    await expect(service.getCustomers()).rejects.toThrow('WAVE_API_KEY');
    await expect(service.getCustomerInvoices('c1')).rejects.toThrow('WAVE_API_KEY');
  });

  test('getCustomerInvoices maps invoice nodes and computes default pageInfo', async () => {
    process.env = { WAVE_API_KEY: 'k', WAVE_BUSINESS_ID: 'b' };

    axios.post.mockResolvedValueOnce({
      data: {
        data: {
          business: {
            invoices: {
              pageInfo: { currentPage: 2, totalPages: 3, totalCount: 9 },
              edges: [
                {
                  node: {
                    id: 'i1',
                    invoiceNumber: '100',
                    status: 'PAID',
                    total: { value: '12.34', currency: { code: 'USD' } },
                    createdAt: '2026-01-01',
                    viewUrl: 'https://example.test/i1',
                  },
                },
                {
                  node: {
                    id: 'i2',
                    invoiceNumber: '101',
                    status: 'SENT',
                    total: null,
                    createdAt: '2026-01-02',
                    viewUrl: 'https://example.test/i2',
                  },
                },
              ],
            },
          },
        },
      },
    });

    const service = require('../src/services/wave');
    const { invoices, pageInfo } = await service.getCustomerInvoices('cust', 2, 5);

    expect(invoices).toEqual([
      {
        id: 'i1',
        invoiceNumber: '100',
        status: 'PAID',
        total: '12.34',
        currency: 'USD',
        createdAt: '2026-01-01',
        viewUrl: 'https://example.test/i1',
      },
      {
        id: 'i2',
        invoiceNumber: '101',
        status: 'SENT',
        total: '',
        currency: '',
        createdAt: '2026-01-02',
        viewUrl: 'https://example.test/i2',
      },
    ]);
    expect(pageInfo).toEqual({ currentPage: 2, totalPages: 3, totalCount: 9 });
  });

  test('getCustomerInvoices returns empty list when edges missing', async () => {
    process.env = { WAVE_API_KEY: 'k', WAVE_BUSINESS_ID: 'b' };

    axios.post.mockResolvedValueOnce({
      data: { data: { business: { invoices: null } } },
    });

    const service = require('../src/services/wave');
    const { invoices, pageInfo } = await service.getCustomerInvoices('cust');

    expect(invoices).toEqual([]);
    expect(pageInfo).toEqual({ currentPage: 1, totalPages: 1, totalCount: 0 });
  });

  test('getCustomers maps edges and returns [] when missing', async () => {
    process.env = { WAVE_API_KEY: 'k', WAVE_BUSINESS_ID: 'b' };

    axios.post
      .mockResolvedValueOnce({
        data: {
          data: {
            business: {
              customers: {
                edges: [
                  { node: { id: 'c1', name: 'Alice', email: 'a@example.test' } },
                  { node: { id: 'c2', name: 'Bob', email: null } },
                ],
              },
            },
          },
        },
      })
      .mockResolvedValueOnce({ data: { data: { business: {} } } });

    const service = require('../src/services/wave');

    const customers = await service.getCustomers();
    expect(customers).toEqual([
      { id: 'c1', name: 'Alice', email: 'a@example.test' },
      { id: 'c2', name: 'Bob', email: null },
    ]);

    const customersEmpty = await service.getCustomers();
    expect(customersEmpty).toEqual([]);
  });
});
