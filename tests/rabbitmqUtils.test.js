describe('rabbitmq utils', () => {
  const prevEnv = process.env;

  afterEach(() => {
    process.env = prevEnv;
    jest.resetModules();
  });

  test('getRabbitMQConfig uses env and fallbacks', () => {
    jest.doMock('dotenv', () => ({ config: jest.fn() }));
    jest.resetModules();
    process.env = {
      RABBITMQ_HOST: 'host',
      RABBITMQ_USERNAME: 'user',
      RABBITMQ_PASSWORD: 'pass',
    };

    const { getRabbitMQConfig } = require('../src/utils/rabbitmq');
    const cfg = getRabbitMQConfig();

    expect(cfg).toEqual({
      protocol: 'amqp',
      hostname: 'host',
      port: 5672,
      username: 'user',
      password: 'pass',
      vhost: '/',
    });
  });

  test('getRabbitMQConfig respects port/vhost overrides', () => {
    jest.doMock('dotenv', () => ({ config: jest.fn() }));
    jest.resetModules();
    process.env = {
      RABBITMQ_HOST: 'host',
      RABBITMQ_PORT: '5673',
      RABBITMQ_VHOST: 'v',
    };

    const { getRabbitMQConfig } = require('../src/utils/rabbitmq');
    const cfg = getRabbitMQConfig();

    expect(cfg.port).toBe('5673');
    expect(cfg.vhost).toBe('v');
  });
});
