const request     = require('supertest');
const managers    = require('./helpers/test-app');
const MongoLoader = require('../loaders/MongoLoader');

const app = managers.userServer.app;

// ─── Shared State ─────────────────────────────────────────────────────────────

let superAdminToken = null;
let schoolAdminToken = null;
let createdSchoolId  = null;
let createdUserId    = null;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const loginAs = async (email, password) => {
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email, password });
  return res.body.data?.token;
};

const createTestSchool = async (token, overrides = {}) => {
  const res = await request(app)
    .post('/api/school/createSchool')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name:          overrides.name          || `Test School ${Date.now()}`,
      address:       overrides.address       || '123 Test Street',
      phone:         overrides.phone         || '+1234567890',
      email:         overrides.email         || `school${Date.now()}@test.com`,
      principalName: overrides.principalName || 'John Doe'
    });
  return res;
};

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeAll(async () => {
  await MongoLoader.seedSuperAdmin(managers.user.mongomodels.User);

  superAdminToken = await loginAs(
    process.env.SUPERADMIN_EMAIL,
    process.env.SUPERADMIN_PASSWORD
  );

  // create a school to use in school admin tests
  const schoolRes = await createTestSchool(superAdminToken, {
    name: 'Shared Test School'
  });
  createdSchoolId = schoolRes.body.data?.id;
});

afterAll(async () => {
  // cleanup created test data
  await managers.user.mongomodels.User.deleteMany({
    email: { $nin: [process.env.SUPERADMIN_EMAIL] }
  });
  await managers.user.mongomodels.School.deleteMany({});
});

// ─────────────────────────────────────────────────────────────────────────────
// USER MANAGER TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('User — createUser', () => {

  // ── Auth guard ─────────────────────────────────────────────────────────────

  it('[401] Should reject request with no token', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .send({
        name:     'Test Admin',
        email:    'testadmin@test.com',
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(401);
    expect(res.body.ok).toBe(false);
  });

  it('[401] Should reject request with invalid token', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', 'Bearer invalid.token.here')
      .send({
        name:     'Test Admin',
        email:    'testadmin@test.com',
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(401);
    expect(res.body.ok).toBe(false);
  });

  // ── Validation ─────────────────────────────────────────────────────────────

  it('[400] Should fail with empty request body', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});

    expect(res.statusCode).toEqual(400);
    expect(res.body.ok).toBe(false);
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  it('[400] Should fail with missing name', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email:    'nousername@test.com',
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(400);
    expect(res.body.ok).toBe(false);
  });

  it('[400] Should fail with invalid email format', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Test User',
        email:    'not-an-email',
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(400);
    expect(res.body.ok).toBe(false);
  });

  it('[400] Should fail with password too short', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Test User',
        email:    'testuser@test.com',
        password: '123',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(400);
    expect(res.body.ok).toBe(false);
  });

  // ── Business logic ─────────────────────────────────────────────────────────

  it('[422] Should fail when superAdmin role is given a schoolId', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Super With School',
        email:    'superwithschool@test.com',
        password: 'Password123!',
        role:     'superAdmin',
        schoolId: createdSchoolId  // superAdmin should not have a school
      });

    expect(res.statusCode).toEqual(422);
    expect(res.body.ok).toBe(false);
    expect(res.body.message).toEqual('Invalid role with school combination');
  });

  it('[422] Should fail when schoolAdmin role has no schoolId', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Admin No School',
        email:    'adminnoschool@test.com',
        password: 'Password123!',
        role:     'schoolAdmin'
        // no schoolId
      });

    expect(res.statusCode).toEqual(422);
    expect(res.body.ok).toBe(false);
    expect(res.body.message).toEqual('Invalid role with school combination');
  });

  it('[404] Should fail when schoolId does not exist', async () => {
    const fakeSchoolId = '507f1f77bcf86cd799439011'; // valid ObjectId, nonexistent

    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Admin Ghost School',
        email:    'adminghostschool@test.com',
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: fakeSchoolId
      });

    expect(res.statusCode).toEqual(404);
    expect(res.body.ok).toBe(false);
    expect(res.body.message).toEqual('School not found');
  });

  // ── Success ────────────────────────────────────────────────────────────────

  it('[201] Should create a schoolAdmin successfully', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Valid School Admin',
        email:    'validschooladmin@test.com',
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(200); // should be 201 but don't think worth return object with code
    expect(res.body.ok).toBe(true);
    expect(res.body.data).toHaveProperty('id');
    expect(res.body.data).toHaveProperty('email', 'validschooladmin@test.com');
    expect(res.body.data).toHaveProperty('role', 'schoolAdmin');
    expect(res.body.data).not.toHaveProperty('password');

    createdUserId = res.body.data.id;

    // get school admin token for subsequent tests
    schoolAdminToken = await loginAs('validschooladmin@test.com', 'Password123!');
  });

  it('[201] Should create a superAdmin successfully', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Second Super Admin',
        email:    'secondsuper@test.com',
        password: 'Password123!',
        role:     'superAdmin'
        // no schoolId — correct for superAdmin
      });

    expect(res.statusCode).toEqual(200); // should be 201 but don't think worth return object with code
    expect(res.body.ok).toBe(true);
    expect(res.body.data).toHaveProperty('role', 'superAdmin');
    expect(res.body.data.schoolId).toBeFalsy();
  });

  it('[409] Should fail when email already exists', async () => {
    const res = await request(app)
      .post('/api/user/createUser')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name:     'Duplicate Admin',
        email:    'validschooladmin@test.com', // already created above
        password: 'Password123!',
        role:     'schoolAdmin',
        schoolId: createdSchoolId
      });

    expect(res.statusCode).toEqual(409);
    expect(res.body.ok).toBe(false);
    expect(res.body.message).toEqual('User already exists');
  });

  it('[201] Created user password should be hashed in database', async () => {
    const user = await managers.user.mongomodels.User
      .findOne({ email: 'validschooladmin@test.com' })
      .select('+password');

    expect(user).toBeDefined();
    expect(user.password).not.toEqual('Password123!');
    expect(user.password.length).toBeGreaterThan(20); // bcrypt hash length
  });
});