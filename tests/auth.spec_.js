// const { _mockClient } = require('../cache/redis-client');
const request = require('supertest');
const managers = require('./helpers/test-app');
const MongoLoader = require('../loaders/MongoLoader');

const app = managers.userServer.app;
let superAdmin = null;

describe('Auth Login', () => {
    beforeAll(async () => {
      superAdmin = await MongoLoader.seedSuperAdmin(managers.user.mongomodels.User);

      // requestSpy = jest
      //   .spyOn(AUTH_SERVICE, "generateToken")
      //   .mockReturnValue(UserMock.getValidUserVerifyAccountToken());

      // await AUTH_SERVICE.register(UserMock.getValidUserToCreate());
      // user = (await USER_SERVICE.getUserByEmail(UserMock.getValidUserToCreate().email)) as IUser;

      // await USER_SERVICE.markUserAsActive(user._id.toUUIDString());
    });

    it('[200] Login with valid email & password (seeded superAdmin)', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({
            email: process.env.SUPERADMIN_EMAIL,
            password: process.env.SUPERADMIN_PASSWORD
          });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.user).toHaveProperty('id');
        expect(res.body.data.user).toHaveProperty('email');
        expect(res.body.data.user).toHaveProperty('name');
        expect(res.body.data.user).toHaveProperty('role');
        expect(res.body.data.user.role).toEqual('superAdmin');
        expect(res.body.data).toHaveProperty("token");
    });

    it('[200] Login is case-insensitive for email', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({
            email:    process.env.SUPERADMIN_EMAIL.toUpperCase(),
            password: process.env.SUPERADMIN_PASSWORD
          });
    
        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('token');
    });

    it('[200] Login response should not expose password', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({
            email:    process.env.SUPERADMIN_EMAIL,
            password: process.env.SUPERADMIN_PASSWORD
          });
    
        expect(res.statusCode).toEqual(200);
        expect(res.body.data.user).not.toHaveProperty('password');
    });

    it('[400] Login with empty request body', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({});

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.errors).toHaveLength(2);
        expect(res.body.errors[0].message).toEqual('Email is required');
        expect(res.body.errors[1].message).toEqual('Password is required');
    });

    it('[400] Login with invalid email', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: "abcdefghij.com", password: "p@ssword" });

      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
      expect(res.body.errors).toHaveLength(1);
      expect(res.body.errors[0].message).toEqual('Email has invalid format');
  });

  it('[400] Login with invalid password (too short)', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: "abc@example.com", password: "p@ss" });

      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
      expect(res.body.errors).toHaveLength(1);
      expect(res.body.errors[0].message).toEqual('Password has invalid length');
  });

    it('[401] Login with email that does not exist', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({
            email: 'email-does-not-exist@test.com',
            password: 'password'
          });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Invalid Credentials');
    });

    it('[401] Login with correct email but wrong password', async () => {
        const res = await request(app)
          .post('/api/auth/login')
          .send({
            email:    process.env.SUPERADMIN_EMAIL,
            password: 'WrongPassword123!'
          });
    
        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Invalid Credentials');
    });
});

describe('Auth Logout', () => {
  beforeAll(async () => {
    // ensure superAdmin exists and get a fresh token
    await MongoLoader.seedSuperAdmin(managers.user.mongomodels.User);

    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email:    process.env.SUPERADMIN_EMAIL,
        password: process.env.SUPERADMIN_PASSWORD
      });

    superAdminToken = res.body.data.token;
  });

  it('[200] Logout with valid token', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${superAdminToken}`);

    expect(res.statusCode).toEqual(200);
    expect(res.body.ok).toBe(true);
  });

  it('[401] Logout with no token', async () => {
    const res = await request(app)
      .post('/api/auth/logout');

    expect(res.statusCode).toEqual(401);
    expect(res.body.ok).toBe(false);
  });

  it('[401] Logout with malformed token', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', 'Bearer this.is.not.valid');

    expect(res.statusCode).toEqual(401);
    expect(res.body.ok).toBe(false);
  });

  it('[401] Logout with malformed Authorization header (no Bearer prefix)', async () => {
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', superAdminToken); // missing "Bearer " prefix

    expect(res.statusCode).toEqual(401);
    expect(res.body.ok).toBe(false);
  });

  it('[401] Logout with an already expired token', async () => {
    const jwt          = require('jsonwebtoken');
    const expiredToken = jwt.sign(
      { userId: 'someid', role: 'superAdmin' },
      process.env.LONG_TOKEN_SECRET || process.env.JWT_SECRET,
      { expiresIn: '0s' }  // expires immediately
    );

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.statusCode).toEqual(401);
    expect(res.body.ok).toBe(false);
  });

  it('[200] Should be able to login again after logout', async () => {
    // logout first
    await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${superAdminToken}`);

    // then login again — should get a fresh token
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email:    process.env.SUPERADMIN_EMAIL,
        password: process.env.SUPERADMIN_PASSWORD
      });

    expect(res.statusCode).toEqual(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.data).toHaveProperty('token');
  });
});
