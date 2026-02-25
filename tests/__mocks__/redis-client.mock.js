const redis = require('redis-mock');

module.exports = {
  createClient: jest.fn(({ prefix, url }) => {
    // redis-mock createClient signature matches real redis
    const redisClient = redis.createClient();
    // console.info("Redis Connection", redisClient);

    return redisClient;
  })
};