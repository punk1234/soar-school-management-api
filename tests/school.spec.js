const request     = require('supertest');
const managers    = require('./helpers/test-app');
const MongoLoader = require('../loaders/MongoLoader');

const app = managers.userServer.app;

// ─── Shared State ─────────────────────────────────────────────────────────────

let superAdminToken = null;
let schoolAdminToken = null;
let createdSchoolId  = null;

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
  await MongoLoader.seedSuperAdmin(managers.user.mongomodels.user);

  superAdminToken = await loginAs(
    process.env.SUPERADMIN_EMAIL,
    process.env.SUPERADMIN_PASSWORD
  );

  // create a school to use in school admin tests
  const schoolRes = await createTestSchool(superAdminToken, {
    name: 'Shared Test School'
  });
  createdSchoolId = schoolRes.body.data?.id;

  // create school admin token
  await request(app)
        .post('/api/user/createUser')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
            name:     'School Admin User',
            email:    'schooladmin@test.com',
            password: 'Password123!',
            role:     'schoolAdmin',
            schoolId: createdSchoolId
        });

    // get schoolAdmin token
    schoolAdminToken = await loginAs('schooladmin@test.com', 'Password123!');
});

afterAll(async () => {
  // cleanup created test data
  await managers.user.mongomodels.user.deleteMany({
    email: { $nin: [process.env.SUPERADMIN_EMAIL] }
  });
  await managers.user.mongomodels.school.deleteMany({});
});

// ─────────────────────────────────────────────────────────────────────────────
// SCHOOL MANAGER TESTS
// ─────────────────────────────────────────────────────────────────────────────

describe('School — createSchool', () => {

    it('[401] Should reject unauthenticated request', async () => {
      const res = await request(app)
        .post('/api/school/createSchool')
        .send({ name: 'Unauthorized School' });
  
      expect(res.statusCode).toEqual(401);
      expect(res.body.ok).toBe(false);
    });
  
    it('[403] Should reject schoolAdmin creating a school', async () => {
      const res = await request(app)
        .post('/api/school/createSchool')
        .set('Authorization', `Bearer ${schoolAdminToken}`)
        .send({
          name:          'Admin Attempt School',
          address:       '123 Street',
          phone:         '+1234567890',
          email:         'adminattempt@test.com',
          principalName: 'Jane Doe'
        });
  
      expect(res.statusCode).toEqual(403);
      expect(res.body.ok).toBe(false);
    });
  
    it('[400] Should fail with empty body', async () => {
      const res = await request(app)
        .post('/api/school/createSchool')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});
  
      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
      expect(res.body.errors).toBeDefined();
    });
  
    it('[400] Should fail with missing required name', async () => {
      const res = await request(app)
        .post('/api/school/createSchool')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          address:       '123 Street',
          phone:         '+1234567890',
          email:         'noname@test.com',
          principalName: 'Jane Doe'
        });
  
      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
    });
  
    it('[201] Should create school successfully', async () => {
      const res = await createTestSchool(superAdminToken, {
        name: 'Brand New School'
      });
  
      expect(res.statusCode).toEqual(200); // not 201 for framework simplicity
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveProperty('id');
      expect(res.body.data).toHaveProperty('name', 'Brand New School');
      expect(res.body.data).toHaveProperty('createdBy');
    });
  
    it('[201] School createdBy should match authenticated user id', async () => {
      const res = await createTestSchool(superAdminToken, {
        name: 'CreatedBy Check School'
      });
  
      // decode token to get userId
      const jwt     = require('jsonwebtoken');
      const decoded = jwt.decode(superAdminToken);
  
      expect(res.statusCode).toEqual(200); // not 201 for framework simplicity
      expect(res.body.data.createdBy).toEqual(decoded.userId);
    });
  
    it('[409] Should fail with duplicate school name', async () => {
      // first creation
      await createTestSchool(superAdminToken, { name: 'Duplicate School Name' });
  
      // second creation with same name
      const res = await createTestSchool(superAdminToken, {
        name: 'Duplicate School Name'
      });
  
      expect(res.statusCode).toEqual(409);
      expect(res.body.ok).toBe(false);
      expect(res.body.message).toEqual('School with name already exists!');
    });
});


describe('School — getSchool', () => {
  
    it('[401] Should reject unauthenticated request', async () => {
      const res = await request(app)
        .get(`/api/school/getSchool?id=${createdSchoolId}`);
  
      expect(res.statusCode).toEqual(401);
      expect(res.body.ok).toBe(false);
    });
  
    it('[400] Should fail with missing id', async () => {
      const res = await request(app)
        .get('/api/school/getSchool')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
    });
  
    it('[400] Should fail with invalid id format', async () => {
      const res = await request(app)
        .get('/api/school/getSchool?id=not-a-valid-id')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
    });
  
    it('[404] Should fail with non-existent school id', async () => {
      const res = await request(app)
        .get('/api/school/getSchool?id=507f1f77bcf86cd799439011')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(404);
      expect(res.body.ok).toBe(false);
      expect(res.body.message).toEqual('School not found');
    });
  
    it('[200] SuperAdmin can get any school by id', async () => {
      const res = await request(app)
        .get(`/api/school/getSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveProperty('id', createdSchoolId);
      expect(res.body.data).toHaveProperty('name');
    });
  
    it('[200] SchoolAdmin can get their own school', async () => {
      const res = await request(app)
        .get(`/api/school/getSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${schoolAdminToken}`);
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveProperty('id', createdSchoolId);
    });
});
  
  
describe('School — listSchools', () => {
  
    it('[401] Should reject unauthenticated request', async () => {
      const res = await request(app)
        .get('/api/school/listSchools');
  
      expect(res.statusCode).toEqual(401);
      expect(res.body.ok).toBe(false);
    });
  
    it('[200] SuperAdmin can list all schools', async () => {
      const res = await request(app)
        .get('/api/school/listSchools')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveProperty('records');
      expect(res.body.data).toHaveProperty('total');
      expect(Array.isArray(res.body.data.records)).toBe(true);
      expect(res.body.data.records.length).toBeGreaterThan(0);
    });
  
    it('[200] SchoolAdmin only sees their own school', async () => {
      const res = await request(app)
        .get('/api/school/listSchools')
        .set('Authorization', `Bearer ${schoolAdminToken}`);
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.ok).toBe(true);
  
      // schoolAdmin should only see their assigned school
      const ids = res.body.data.records.map(s => s.id);
      expect(ids).toContain(createdSchoolId);
      expect(res.body.data.total).toEqual(1);
    });
  
    it('[200] Supports pagination params', async () => {
      const res = await request(app)
        .get('/api/school/listSchools?page=1&limit=2')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.data.records.length).toBeLessThanOrEqual(2);
    });
});


describe('School — updateSchool', () => {
  
    it('[401] Should reject unauthenticated request', async () => {
      const res = await request(app)
        .patch(`/api/school/updateSchool?id=${createdSchoolId}`)
        .send({ name: 'Updated Name' });
  
      expect(res.statusCode).toEqual(401);
      expect(res.body.ok).toBe(false);
    });
  
    it('[404] Should fail with non-existent school id', async () => {
      const res = await request(app)
        .patch('/api/school/updateSchool?id=507f1f77bcf86cd799439011')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: 'Updated Name' });
  
      expect(res.statusCode).toEqual(404);
      expect(res.body.ok).toBe(false);
      expect(res.body.message).toEqual('School not found');
    });
  
    it('[200] SuperAdmin can update any school', async () => {
      const res = await request(app)
        .patch(`/api/school/updateSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ principalName: 'Updated Principal' });
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.ok).toBe(true);
      expect(res.body.data).toHaveProperty('principalName', 'Updated Principal');
    });
  
    it('[200] Supports partial updates without affecting other fields', async () => {
      // get original school first
      const original = await request(app)
        .get(`/api/school/getSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      const originalEmail = original.body.data.email;
  
      // update only phone
      const res = await request(app)
        .patch(`/api/school/updateSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ phone: '+9999999999' });
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.data).toHaveProperty('phone', '+9999999999');
      // email should be unchanged
      expect(res.body.data.email).toEqual(originalEmail);
    });
  
    it('[409] Should fail when updating to a name that already exists', async () => {
      // create another school to conflict with
      await createTestSchool(superAdminToken, { name: 'Conflict School' });
  
      const res = await request(app)
        .patch(`/api/school/updateSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ name: 'Conflict School' });
  
      expect(res.statusCode).toEqual(409);
      expect(res.body.ok).toBe(false);
      expect(res.body.message).toEqual('School with name already exists!');
    });
});


describe('School — deleteSchool', () => {
  
    it('[401] Should reject unauthenticated request', async () => {
      const res = await request(app)
        .delete(`/api/school/deleteSchool?id=${createdSchoolId}`);
  
      expect(res.statusCode).toEqual(401);
      expect(res.body.ok).toBe(false);
    });
  
    it('[403] SchoolAdmin cannot delete a school', async () => {
      const res = await request(app)
        .delete(`/api/school/deleteSchool?id=${createdSchoolId}`)
        .set('Authorization', `Bearer ${schoolAdminToken}`);
  
      expect(res.statusCode).toEqual(403);
      expect(res.body.ok).toBe(false);
    });
  
    it('[400] Should fail with missing id', async () => {
      const res = await request(app)
        .delete('/api/school/deleteSchool')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(400);
      expect(res.body.ok).toBe(false);
    });
  
    it('[404] Should fail with non-existent school id', async () => {
      const res = await request(app)
        .delete('/api/school/deleteSchool?id=507f1f77bcf86cd799439011')
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(404);
      expect(res.body.ok).toBe(false);
      expect(res.body.message).toEqual('School not found');
    });
  
    it('[200] SuperAdmin can delete a school', async () => {
      // create a dedicated school to delete so we don't affect other tests
      const created = await createTestSchool(superAdminToken, {
        name: 'School To Delete'
      });
      const schoolToDeleteId = created.body.data.id;
  
      const res = await request(app)
        .delete(`/api/school/deleteSchool?id=${schoolToDeleteId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(200);
      expect(res.body.ok).toBe(true);
    });
  
    it('[404] Deleted school should no longer be retrievable', async () => {
      const created = await createTestSchool(superAdminToken, {
        name: 'School To Delete And Verify'
      });
      const schoolToDeleteId = created.body.data.id;
  
      // delete it
      await request(app)
        .delete(`/api/school/deleteSchool?id=${schoolToDeleteId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      // attempt to retrieve it
      const res = await request(app)
        .get(`/api/school/getSchool?id=${schoolToDeleteId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);
  
      expect(res.statusCode).toEqual(404);
      expect(res.body.ok).toBe(false);
    });
});
