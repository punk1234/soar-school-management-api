const request     = require('supertest');
const managers    = require('./helpers/test-app');
const MongoLoader = require('../loaders/MongoLoader');

const app = managers.userServer.app;

let superAdminToken  = null;
let schoolAdminToken = null;
let createdSchoolId  = null;
let otherSchoolId    = null;

// ─── Helpers ──────────────────────────────────────────────────────────────────

const loginAs = async (email, password) => {
    const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password });
    return res.body.data?.token || null;
};

const createTestClassroom = async (token, overrides = {}) => {
    return request(app)
        .post('/api/classroom/createClassroom')
        .set('Authorization', `Bearer ${token}`)
        .send({
            name:      overrides.name      || `Classroom ${Date.now()}`,
            capacity:  overrides.capacity  ?? 30,
            resources: overrides.resources ?? ['whiteboard'],
            schoolId:  overrides.schoolId  || createdSchoolId
        });
};

// ─── Global Setup ─────────────────────────────────────────────────────────────

beforeAll(async () => {
    await MongoLoader.seedSuperAdmin(managers.user.mongomodels.User);

    superAdminToken = await loginAs(
        process.env.SUPERADMIN_EMAIL,
        process.env.SUPERADMIN_PASSWORD
    );
    if (!superAdminToken) throw new Error('beforeAll: failed to get superAdminToken');

    // create primary school
    const schoolRes = await request(app)
        .post('/api/school/createSchool')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
            name:          'Primary Test School',
            address:       '123 Main St',
            phone:         '+1234567890',
            email:         'primary@school.com',
            principalName: 'Alice Smith'
        });

    createdSchoolId = schoolRes.body.data?.id;
    if (!createdSchoolId) {
        console.error('beforeAll: school creation failed', schoolRes.body);
        throw new Error('beforeAll: createdSchoolId is null');
    }

    // create a second school for cross-school tests
    const otherSchoolRes = await request(app)
        .post('/api/school/createSchool')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
            name:          'Other Test School',
            address:       '456 Other St',
            phone:         '+9876543210',
            email:         'other@school.com',
            principalName: 'Bob Jones'
        });

    otherSchoolId = otherSchoolRes.body.data?.id;

    // create school admin for primary school
    await request(app)
        .post('/api/user/createUser')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
            name:     'School Admin',
            email:    'classroomadmin@test.com',
            password: 'Password123!',
            role:     'schoolAdmin',
            schoolId: createdSchoolId
        });

    schoolAdminToken = await loginAs('classroomadmin@test.com', 'Password123!');
    if (!schoolAdminToken) throw new Error('beforeAll: failed to get schoolAdminToken');
});

afterAll(async () => {
    await managers.user.mongomodels.Student.deleteMany({});
    await managers.user.mongomodels.Classroom.deleteMany({});
    await managers.user.mongomodels.School.deleteMany({});
    await managers.user.mongomodels.User.deleteMany({
        email: { $nin: [process.env.SUPERADMIN_EMAIL] }
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// CLASSROOM — createClassroom
// ─────────────────────────────────────────────────────────────────────────────

describe('Classroom — createClassroom', () => {

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .send({ name: 'Room A', capacity: 30, schoolId: createdSchoolId });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with empty body', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({});

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.errors).toBeDefined();
    });

    it('[400] Should fail with missing required name', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ capacity: 30, schoolId: createdSchoolId });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with missing required schoolId', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ name: 'Room A', capacity: 30 });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail when capacity is less than 1', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ name: 'Room A', capacity: 0, schoolId: createdSchoolId });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail when resources contains duplicates', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                name:      'Room A',
                capacity:  30,
                schoolId:  createdSchoolId,
                resources: ['projector', 'projector']  // duplicate
            });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Resources has duplicates');
    });

    it('[404] Should fail when schoolId does not exist', async () => {
        const res = await request(app)
            .post('/api/classroom/createClassroom')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                name:      'Room A',
                capacity:  30,
                schoolId:  '507f1f77bcf86cd799439011',  // nonexistent
                resources: []
            });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('School not found');
    });

    it('[200] Should create classroom successfully', async () => {
        const res = await createTestClassroom(superAdminToken, {
            name: 'Science Lab'
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('id');
        expect(res.body.data).toHaveProperty('name', 'Science Lab');
        expect(res.body.data).toHaveProperty('schoolId');
        expect(res.body.data).not.toHaveProperty('_id');
    });

    it('[200] Should create classroom with no resources', async () => {
        const res = await createTestClassroom(superAdminToken, {
            name:      'Empty Room',
            resources: []
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.resources).toEqual([]);
    });

    it('[200] Should create classroom with multiple valid resources', async () => {
        const res = await createTestClassroom(superAdminToken, {
            name:      'Tech Room',
            resources: ['projector', 'whiteboard', 'computers']
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.resources).toHaveLength(3);
    });

    it('[409] Should fail with duplicate classroom name in same school', async () => {
        await createTestClassroom(superAdminToken, { name: 'Duplicate Room' });

        const res = await createTestClassroom(superAdminToken, {
            name: 'Duplicate Room'  // same name, same school
        });

        expect(res.statusCode).toEqual(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom already exist in school');
    });

    // it('[200] Same classroom name in different school should succeed', async () => {
    //     await createTestClassroom(superAdminToken, { name: 'Common Room' });

    //     const res = await createTestClassroom(superAdminToken, {
    //         name:     'Common Room',
    //         schoolId: otherSchoolId   // different school — should be fine
    //     });

    //     expect(res.statusCode).toEqual(200);
    //     expect(res.body.ok).toBe(true);
    // });
});

// ─────────────────────────────────────────────────────────────────────────────
// CLASSROOM — getClassroom
// ─────────────────────────────────────────────────────────────────────────────

describe('Classroom — getClassroom', () => {

    let classroomId = null;

    beforeAll(async () => {
        const res = await createTestClassroom(superAdminToken, {
            name: 'Get Test Room'
        });
        classroomId = res.body.data?.id;
        if (!classroomId) throw new Error('getClassroom beforeAll: failed to create classroom');
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .get(`/api/classroom/getClassroom?id=${classroomId}`);

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should return 404 for non-existent classroom', async () => {
        const res = await request(app)
            .get('/api/classroom/getClassroom?id=507f1f77bcf86cd799439011')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom not found');
    });

    it('[200] Should return classroom with populated schoolId', async () => {
        const res = await request(app)
            .get(`/api/classroom/getClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('id', classroomId);
        expect(res.body.data).toHaveProperty('schoolId');
        // schoolId should be populated object not just an id string
        expect(typeof res.body.data.schoolId).toEqual('object');
    });

    it('[200] SchoolAdmin can get classroom', async () => {
        const res = await request(app)
            .get(`/api/classroom/getClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${schoolAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// CLASSROOM — listClassrooms
// ─────────────────────────────────────────────────────────────────────────────

describe('Classroom — listClassrooms', () => {

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .get('/api/classroom/listClassrooms');

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[200] SuperAdmin can list all classrooms', async () => {
        const res = await request(app)
            .get('/api/classroom/listClassrooms')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('records');
        expect(res.body.data).toHaveProperty('total');
        expect(Array.isArray(res.body.data.records)).toBe(true);
        expect(res.body.data.total).toBeGreaterThan(0);
    });

    it('[200] Can filter classrooms by schoolId', async () => {
        const res = await request(app)
            .get(`/api/classroom/listClassrooms?schoolId=${createdSchoolId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        // every returned record should belong to the filtered school
        res.body.data.records.forEach(c => {
            expect(c.schoolId.toString()).toEqual(createdSchoolId);
        });
    });

    it('[200] Pagination limit is respected', async () => {
        const res = await request(app)
            .get('/api/classroom/listClassrooms?page=1&limit=2')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.records.length).toBeLessThanOrEqual(2);
    });

    it('[200] Returns empty records for schoolId with no classrooms', async () => {
        // create a fresh school with no classrooms
        const newSchool = await request(app)
            .post('/api/school/createSchool')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                name:          'Empty School',
                address:       '789 Empty Rd',
                principalName: 'No One'
            });

        const emptySchoolId = newSchool.body.data?.id;

        const res = await request(app)
            .get(`/api/classroom/listClassrooms?schoolId=${emptySchoolId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.records).toHaveLength(0);
        expect(res.body.data.total).toEqual(0);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// CLASSROOM — updateClassroom
// ─────────────────────────────────────────────────────────────────────────────

describe('Classroom — updateClassroom', () => {

    let classroomId = null;

    beforeAll(async () => {
        const res = await createTestClassroom(superAdminToken, {
            name:     'Update Test Room',
            capacity: 25
        });
        classroomId = res.body.data?.id;
        if (!classroomId) throw new Error('updateClassroom beforeAll: failed to create classroom');
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .patch(`/api/classroom/updateClassroom?id=${classroomId}`)
            .send({ name: 'New Name' });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[422] Should fail when trying to change schoolId', async () => {
        const res = await request(app)
            .patch(`/api/classroom/updateClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ schoolId: otherSchoolId });

        expect(res.statusCode).toEqual(422);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('School cannot be changed for a classroom');
    });

    it('[400] Should fail when capacity is less than 1', async () => {
        const res = await request(app)
            .patch(`/api/classroom/updateClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ capacity: 0 });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail when resources contains duplicates', async () => {
        const res = await request(app)
            .patch(`/api/classroom/updateClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ resources: ['projector', 'projector'] });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should fail for non-existent classroom', async () => {
        const res = await request(app)
            .patch('/api/classroom/updateClassroom?id=507f1f77bcf86cd799439011')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ name: 'Updated Name' });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom not found');
    });

    it('[200] Should update classroom name successfully', async () => {
        const res = await request(app)
            .patch(`/api/classroom/updateClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ name: 'Renamed Room' });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('name', 'Renamed Room');
    });

    it('[200] Partial update does not affect other fields', async () => {
        const original = await request(app)
            .get(`/api/classroom/getClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        const originalName = original.body.data.name;

        const res = await request(app)
            .patch(`/api/classroom/updateClassroom?id=${classroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ capacity: 50 });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data).toHaveProperty('capacity', 50);
        expect(res.body.data.name).toEqual(originalName);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// CLASSROOM — deleteClassroom
// ─────────────────────────────────────────────────────────────────────────────

describe('Classroom — deleteClassroom', () => {

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .delete('/api/classroom/deleteClassroom?id=507f1f77bcf86cd799439011');

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should fail for non-existent classroom', async () => {
        const res = await request(app)
            .delete('/api/classroom/deleteClassroom?id=507f1f77bcf86cd799439011')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom not found');
    });

    it('[200] Should delete classroom successfully', async () => {
        const created = await createTestClassroom(superAdminToken, {
            name: 'Room To Delete'
        });
        expect(created.body.data).toBeDefined();
        const idToDelete = created.body.data.id;

        const res = await request(app)
            .delete(`/api/classroom/deleteClassroom?id=${idToDelete}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
    });

    it('[404] Deleted classroom should no longer be retrievable', async () => {
        const created = await createTestClassroom(superAdminToken, {
            name: 'Room To Delete And Verify'
        });
        const idToDelete = created.body.data.id;

        await request(app)
            .delete(`/api/classroom/deleteClassroom?id=${idToDelete}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        const res = await request(app)
            .get(`/api/classroom/getClassroom?id=${idToDelete}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
    });
});
