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

const createTestStudent = async (token, overrides = {}) => {
    return request(app)
        .post('/api/student/createStudent')
        .set('Authorization', `Bearer ${token}`)
        .send({
            firstName:      overrides.firstName      || 'John',
            lastName:       overrides.lastName       || 'Doe',
            email:          overrides.email          || `student${Date.now()}@test.com`,
            phone:          overrides.phone          || '+1234567890',
            gender:         overrides.gender         || 'M',
            dateOfBirth:    overrides.dateOfBirth    || '2000-01-15',
            enrollmentDate: overrides.enrollmentDate || '2023-09-01',
            schoolId:       overrides.schoolId       || createdSchoolId,
            classroomId:    overrides.classroomId    || null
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
// STUDENT — createStudent
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — createStudent', () => {

    let classroomId = null;

    beforeAll(async () => {
        const res = await createTestClassroom(superAdminToken, {
            name:     'Student Test Room',
            capacity: 2   // intentionally small for capacity test
        });
        classroomId = res.body.data?.id;
        if (!classroomId) throw new Error('createStudent beforeAll: failed to create classroom');
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .post('/api/student/createStudent')
            .send({ firstName: 'John', lastName: 'Doe', gender: 'M', schoolId: createdSchoolId });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with empty body', async () => {
        const res = await request(app)
            .post('/api/student/createStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({});

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.errors).toBeDefined();
    });

    it('[400] Should fail with missing firstName', async () => {
        const res = await request(app)
            .post('/api/student/createStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                lastName:  'Doe',
                gender:    'M',
                schoolId:  createdSchoolId
            });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with invalid gender value', async () => {
        const res = await createTestStudent(superAdminToken, {
            gender: 'X'  // not in enum M, F, O
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail when dateOfBirth is in the future', async () => {
        const res = await createTestStudent(superAdminToken, {
            dateOfBirth: '2099-01-01'
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Date of birth cannot be in the future');
    });

    it('[400] Should fail when enrollmentDate is in the future', async () => {
        const res = await createTestStudent(superAdminToken, {
            enrollmentDate: '2099-09-01'
        });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Enrollment date cannot be in the future');
    });

    it('[404] Should fail when classroomId does not exist', async () => {
        const res = await createTestStudent(superAdminToken, {
            classroomId: '507f1f77bcf86cd799439011'
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom not found');
    });

    it('[404] Should fail when schoolId does not exist (no classroom provided)', async () => {
        const res = await createTestStudent(superAdminToken, {
            schoolId:    '507f1f77bcf86cd799439011',
            classroomId: null
        });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('School not found');
    });

    it('[409] Should fail when classroomId does not belong to the given schoolId', async () => {
        const res = await createTestStudent(superAdminToken, {
            schoolId:    otherSchoolId,   // different school
            classroomId: classroomId      // classroom belongs to createdSchoolId
        });

        expect(res.statusCode).toEqual(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom ID does not match school ID');
    });

    it('[200] Should create student successfully with classroom', async () => {
        const res = await createTestStudent(superAdminToken, {
            email:       'student.with.class@test.com',
            classroomId: classroomId
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('id');
        expect(res.body.data).toHaveProperty('firstName', 'John');
        expect(res.body.data).toHaveProperty('status', 'ACTIVE');
        expect(res.body.data).not.toHaveProperty('_id');
    });

    it('[200] Should create student successfully without classroom', async () => {
        const res = await createTestStudent(superAdminToken, {
            email:       'student.no.class@test.com',
            classroomId: null
        });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data.classroomId).toBeFalsy();
    });

    it('[409] Should fail with duplicate email', async () => {
        const email = `duplicate${Date.now()}@test.com`;

        await createTestStudent(superAdminToken, { email });

        const res = await createTestStudent(superAdminToken, { email }); // same email

        expect(res.statusCode).toEqual(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student already exist');
    });

    it('[422] Should fail when classroom is at full capacity', async () => {
        // capacity is 2 — fill it up first
        await createTestStudent(superAdminToken, {
            email:       `cap1${Date.now()}@test.com`,
            classroomId: classroomId
        });
        await createTestStudent(superAdminToken, {
            email:       `cap2${Date.now()}@test.com`,
            classroomId: classroomId
        });

        // third student should be rejected
        const res = await createTestStudent(superAdminToken, {
            email:       `cap3${Date.now()}@test.com`,
            classroomId: classroomId
        });

        expect(res.statusCode).toEqual(422);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toContain('Classroom capacity has already been reached');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT — getStudent
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — getStudent', () => {

    let studentId = null;

    beforeAll(async () => {
        const res = await createTestStudent(superAdminToken, {
            email: 'getstudent@test.com'
        });
        studentId = res.body.data?.id;
        if (!studentId) throw new Error('getStudent beforeAll: failed to create student');
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .get(`/api/student/getStudent?id=${studentId}`);

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should return 404 for non-existent student', async () => {
        const res = await request(app)
            .get('/api/student/getStudent?id=507f1f77bcf86cd799439011')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student not found');
    });

    it('[200] Should return student with populated school and classroom', async () => {
        const res = await request(app)
            .get(`/api/student/getStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('id', studentId);
        expect(res.body.data).toHaveProperty('firstName');
        expect(res.body.data).toHaveProperty('lastName');
        // schoolId should be populated
        expect(typeof res.body.data.schoolId).toEqual('object');
    });

    it('[200] Response should not expose internal _id', async () => {
        const res = await request(app)
            .get(`/api/student/getStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.body.data).not.toHaveProperty('_id');
        expect(res.body.data).toHaveProperty('id');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT — listStudents
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — listStudents', () => {

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .get('/api/student/listStudents');

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[200] SuperAdmin can list all students', async () => {
        const res = await request(app)
            .get('/api/student/listStudents')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('records');
        expect(res.body.data).toHaveProperty('total');
        expect(Array.isArray(res.body.data.records)).toBe(true);
    });

    it('[200] Can filter students by schoolId', async () => {
        const res = await request(app)
            .get(`/api/student/listStudents?schoolId=${createdSchoolId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        res.body.data.records.forEach(s => {
            expect(s.schoolId.toString()).toEqual(createdSchoolId);
        });
    });

    it('[200] Can filter students by classroomId', async () => {
        const classRes = await createTestClassroom(superAdminToken, {
            name: 'Filter Test Room'
        });
        const filterClassroomId = classRes.body.data.id;

        await createTestStudent(superAdminToken, {
            email:       `filtertest${Date.now()}@test.com`,
            classroomId: filterClassroomId
        });

        const res = await request(app)
            .get(`/api/student/listStudents?classroomId=${filterClassroomId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        res.body.data.records.forEach(s => {
            expect(s.classroomId.toString()).toEqual(filterClassroomId);
        });
    });

    it('[200] Pagination limit is respected', async () => {
        const res = await request(app)
            .get('/api/student/listStudents?page=1&limit=2')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.data.records.length).toBeLessThanOrEqual(2);
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT — updateStudent
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — updateStudent', () => {

    let studentId = null;

    beforeAll(async () => {
        const res = await createTestStudent(superAdminToken, {
            email: 'updatestudent@test.com'
        });
        studentId = res.body.data?.id;
        if (!studentId) throw new Error('updateStudent beforeAll: failed to create student');
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .patch(`/api/student/updateStudent?id=${studentId}`)
            .send({ firstName: 'Jane' });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail when dateOfBirth is in the future', async () => {
        const res = await request(app)
            .patch(`/api/student/updateStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ dateOfBirth: '2099-01-01' });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Date of birth cannot be in the future');
    });

    it('[404] Should fail for non-existent student', async () => {
        const res = await request(app)
            .patch('/api/student/updateStudent?id=507f1f77bcf86cd799439011')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ firstName: 'Jane' });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student not found');
    });

    it('[200] Should update student name successfully', async () => {
        const res = await request(app)
            .patch(`/api/student/updateStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ firstName: 'Jane' });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('firstName', 'Jane');
    });

    it('[200] Partial update does not affect other fields', async () => {
        const original = await request(app)
            .get(`/api/student/getStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        const originalLastName = original.body.data.lastName;

        const res = await request(app)
            .patch(`/api/student/updateStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ phone: '+9999999999' });

        expect(res.statusCode).toEqual(200);
        expect(res.body.data).toHaveProperty('phone', '+9999999999');
        expect(res.body.data.lastName).toEqual(originalLastName);
    });

    it('[409] Should fail with duplicate email on update', async () => {
        const other = await createTestStudent(superAdminToken, {
            email: 'other.student.update@test.com'
        });

        const res = await request(app)
            .patch(`/api/student/updateStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ email: 'other.student.update@test.com' }); // email belongs to other

        expect(res.statusCode).toEqual(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student already exist');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT — enrollStudent
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — enrollStudent', () => {

    let studentId   = null;
    let classroomId = null;

    beforeAll(async () => {
        const classRes = await createTestClassroom(superAdminToken, {
            name:     'Enroll Test Room',
            capacity: 10
        });
        classroomId = classRes.body.data?.id;

        const studentRes = await createTestStudent(superAdminToken, {
            email:       'enrolltest@test.com',
            classroomId: null   // start without a classroom
        });
        studentId = studentRes.body.data?.id;

        if (!classroomId || !studentId) {
            throw new Error('enrollStudent beforeAll: setup failed');
        }
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .send({ studentId, classroomId });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with missing studentId', async () => {
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ classroomId });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with missing classroomId', async () => {
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ studentId });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should fail with non-existent studentId', async () => {
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                studentId:   '507f1f77bcf86cd799439011',
                classroomId: classroomId
            });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student not found');
    });

    it('[404] Should fail with non-existent classroomId', async () => {
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                studentId:   studentId,
                classroomId: '507f1f77bcf86cd799439011'
            });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Classroom not found');
    });

    it('[200] Should enroll student in classroom successfully', async () => {
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ studentId, classroomId });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.data).toHaveProperty('classroomId');
        expect(res.body.data).toHaveProperty('status', 'ACTIVE');
    });

    it('[409] Should fail when student is already enrolled in same classroom', async () => {
        // student is already in classroomId from previous test
        const res = await request(app)
            .post('/api/student/enrollStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ studentId, classroomId }); // same classroom again

        expect(res.statusCode).toEqual(409);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student already enrolled in classroom');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT — transferStudent
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — transferStudent', () => {

    let studentId = null;

    beforeAll(async () => {
        const res = await createTestStudent(superAdminToken, {
            email:    'transfertest@test.com',
            schoolId: createdSchoolId
        });
        studentId = res.body.data?.id;
        if (!studentId) throw new Error('transferStudent beforeAll: failed to create student');
    });

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .send({ studentId, targetSchoolId: otherSchoolId });

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with missing studentId', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ targetSchoolId: otherSchoolId });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[400] Should fail with missing targetSchoolId', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ studentId });

        expect(res.statusCode).toEqual(400);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should fail with non-existent studentId', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                studentId:      '507f1f77bcf86cd799439011',
                targetSchoolId: otherSchoolId
            });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student not found');
    });

    it('[404] Should fail with non-existent targetSchoolId', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                studentId:      studentId,
                targetSchoolId: '507f1f77bcf86cd799439011'
            });

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Target School not found');
    });

    it('[422] Should fail when transferring to the same school', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({
                studentId:      studentId,
                targetSchoolId: createdSchoolId  // same school as student's current school
            });

        expect(res.statusCode).toEqual(422);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Transfer cannot be within same school');
    });

    it('[200] Should transfer student to different school successfully', async () => {
        const res = await request(app)
            .post('/api/student/transferStudent')
            .set('Authorization', `Bearer ${superAdminToken}`)
            .send({ studentId, targetSchoolId: otherSchoolId });

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
        // new student record should belong to target school
        expect(res.body.data.schoolId.toString()).toEqual(otherSchoolId);
        expect(res.body.data).toHaveProperty('status', 'ACTIVE');
    });

    it('[200] Original student record should be marked TRANSFERRED after transfer', async () => {
        const original = await request(app)
            .get(`/api/student/getStudent?id=${studentId}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(original.body.data).toHaveProperty('status', 'TRANSFERRED');
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// STUDENT — deleteStudent
// ─────────────────────────────────────────────────────────────────────────────

describe('Student — deleteStudent', () => {

    it('[401] Should reject unauthenticated request', async () => {
        const res = await request(app)
            .delete('/api/student/deleteStudent?id=507f1f77bcf86cd799439011');

        expect(res.statusCode).toEqual(401);
        expect(res.body.ok).toBe(false);
    });

    it('[404] Should fail for non-existent student', async () => {
        const res = await request(app)
            .delete('/api/student/deleteStudent?id=507f1f77bcf86cd799439011')
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
        expect(res.body.message).toEqual('Student not found');
    });

    it('[200] Should delete student successfully', async () => {
        const created = await createTestStudent(superAdminToken, {
            email: `delete.me${Date.now()}@test.com`
        });
        expect(created.body.data).toBeDefined();
        const idToDelete = created.body.data.id;

        const res = await request(app)
            .delete(`/api/student/deleteStudent?id=${idToDelete}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(200);
        expect(res.body.ok).toBe(true);
    });

    it('[404] Deleted student should no longer be retrievable', async () => {
        const created = await createTestStudent(superAdminToken, {
            email: `delete.verify${Date.now()}@test.com`
        });
        const idToDelete = created.body.data.id;

        await request(app)
            .delete(`/api/student/deleteStudent?id=${idToDelete}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        const res = await request(app)
            .get(`/api/student/getStudent?id=${idToDelete}`)
            .set('Authorization', `Bearer ${superAdminToken}`);

        expect(res.statusCode).toEqual(404);
        expect(res.body.ok).toBe(false);
    });
});