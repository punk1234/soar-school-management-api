jest.mock("./cache/redis-client.js", () =>
  jest.requireActual("./tests/__mocks__/redis-client.mock"),
);

jest.mock("ioredis", () => jest.requireActual("ioredis-mock"));
// jest.mock("redis", () => jest.requireActual("redis-mock"));

jest.mock('ion-cortex');
jest.mock('oyster-db');
jest.mock('aeon-machine');
