jest.mock('axios', () => ({ get: jest.fn() }));
jest.mock('xml2js', () => ({ parseStringPromise: jest.fn() }));

const axios = require('axios');
const { parseStringPromise } = require('xml2js');

describe('namecheap service', () => {
  const prevEnv = process.env;

  afterEach(() => {
    process.env = prevEnv;
    jest.clearAllMocks();
  });

  test('getDomains throws when env missing', async () => {
    process.env = {};
    const service = require('../src/services/namecheap');
    await expect(service.getDomains()).rejects.toThrow('NAMECHEAP_API_USER');
  });

  test('getDomains maps parsed XML response into domain objects', async () => {
    process.env = {
      NAMECHEAP_API_USER: 'u',
      NAMECHEAP_API_KEY: 'k',
      NAMECHEAP_USERNAME: 'un',
      NAMECHEAP_CLIENT_IP: '127.0.0.1',
    };

    axios.get.mockResolvedValueOnce({ data: '<xml />' });
    parseStringPromise.mockResolvedValueOnce({
      ApiResponse: {
        CommandResponse: [
          {
            DomainGetListResult: [
              {
                Domain: [
                  { $: { Name: 'a.com', Expires: '2026-01-01', Created: '2020-01-01', IsExpired: 'false', AutoRenew: 'true', IsLocked: 'false', WhoisGuard: 'ENABLED', IsPremium: 'false', IsOurDNS: 'true' } },
                ],
              },
            ],
          },
        ],
      },
    });

    const service = require('../src/services/namecheap');
    const domains = await service.getDomains();

    expect(domains).toEqual([
      {
        domain: 'a.com',
        expires: '2026-01-01',
        created: '2020-01-01',
        isExpired: false,
        autoRenew: true,
        isLocked: false,
        whoisGuard: 'ENABLED',
        isPremium: false,
        isOurDNS: true,
      },
    ]);

    expect(axios.get).toHaveBeenCalledWith(
      'https://api.namecheap.com/xml.response',
      expect.objectContaining({ params: expect.objectContaining({ Command: 'namecheap.domains.getList' }) }),
    );
  });

  test('getDomains returns [] when response shape missing domains', async () => {
    process.env = {
      NAMECHEAP_API_USER: 'u',
      NAMECHEAP_API_KEY: 'k',
      NAMECHEAP_USERNAME: 'un',
      NAMECHEAP_CLIENT_IP: '127.0.0.1',
    };

    axios.get.mockResolvedValueOnce({ data: '<xml />' });
    parseStringPromise.mockResolvedValueOnce({ ApiResponse: { CommandResponse: [{}] } });

    const service = require('../src/services/namecheap');
    const domains = await service.getDomains();
    expect(domains).toEqual([]);
  });
});
