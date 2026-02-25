const timeHelper = require("../../_common/time.helper");

module.exports = class StudenManager {

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.httpExposed         = [
            'post=createStudent', 'get=getStudent', 'get=listStudents', 'patch=updateStudent', 'delete=deleteStudent', 
            'post=enrollStudent', 'post=transferStudent'
        ];
    }

    /**
     * @desc Create student for a school or specific classroom
     */
    async createStudent({__auth, firstName, lastName, email, phone, gender, dateOfBirth, enrollmentDate, classroomId, schoolId}){
        if (__auth.role === "schoolAdmin" && __auth.school !== schoolId) {
            return { error: "Forbidden", code: 403 };
        }

        let student = {
            firstName: firstName?.trim(),
            lastName: lastName?.trim(),
            email: email?.toLowerCase(),
            phone,
            gender,
            dateOfBirth,
            enrollmentDate,
            classroomId,
            schoolId,
            createdBy: __auth.userId
        };

        let classroom, foundSchool;

        // Validation
        let result = await this.validators.student.createStudent(student);
        if(result) return { errors: result };

        if(dateOfBirth && !timeHelper.isLessThanNow(dateOfBirth))
            return { error: "Date of birth cannot be in the future", code: 400 };
        if(enrollmentDate && !timeHelper.isLessThanNow(enrollmentDate))
            return { error: "Enrollment date cannot be in the future", code: 400 };

        if(classroomId) {
            classroom = await this.mongomodels.classroom.findById(classroomId);
            if(!classroom) return { error: "Classroom not found", code: 404 };
            if(schoolId !== classroom.schoolId.toString()) {
                return { error: "Classroom ID does not match school ID", code: 409 };
            }

            if(classroom.capacity) {
                const studentCount = await this.mongomodels.student.countDocuments({ classroomId });
                if(studentCount >= classroom.capacity) {
                    return {
                        error: "Classroom capacity has already been reached, maybe try another classroom",
                        code: 422
                    };
                }
            }
        } else {
            foundSchool = await this.mongomodels.school.findById(schoolId);
            if(!foundSchool) return { error: "School not found", code: 404 };
        }

        let createdStudent = null;

        try {
            createdStudent = await this.mongomodels.student.create(student);
        } catch (err) {
            if (err.code === 11000) return { error: "Student already exist", code: 409 };

            console.error("[createStudent]", err);
            return { error: "Error occured, please try again", code: 500 };
        }

        return createdStudent;
    }

    async getStudent({__auth, id}){
        let result = await this.validators.student.getStudent({id});
        if(result) return { errors: result };

        let student = await this.mongomodels.student.findById(id);
        if(!student) return { error: "Student not found", code: 404 };

        if(__auth.role === "schoolAdmin" && student.schoolId.toString() !== __auth.school) {
            return { error: "Forbidden", code: 403 };
        }

        return student;
    }

    async listStudents({__auth, schoolId, classroomId, page, limit}){
        let query = {};

        if (__auth.role === "schoolAdmin" && schoolId && schoolId !== __auth.school)
            return { error: "Forbidden", code: 403 };

        page = Number(page || 1);
        limit = Number(limit || 20);

        if(schoolId) query.schoolId = schoolId;
        if(classroomId) query.classroomId = classroomId;

        const [records, total] = await Promise.all([
            this.mongomodels.student.find(query)
                .skip((page - 1) * limit)
                .limit(limit)
                .sort({ schoolId: 1, name: 1 }), // leverage index
            this.mongomodels.student.countDocuments(query)
        ]);

        return { records, total };
    }

    /**
     * @desc Update student
     */
    async updateStudent({__auth, id, firstName, lastName, email, phone, gender, dateOfBirth, status}){
        let data = {
            firstName: firstName?.trim(),
            lastName: lastName?.trim(),
            email: email?.toLowerCase(),
            phone,
            gender,
            dateOfBirth,
            status
        };

        // Clean undefined properties to allow partial updates
        Object.keys(data).forEach(key => data[key] === undefined && delete data[key]);

        let result = await this.validators.student.updateStudent(data);
        if(result) return { errors: result };

        if(dateOfBirth && !timeHelper.isLessThanNow(dateOfBirth))
            return { error: "Date of birth cannot be in the future", code: 400 };

        try {
            const student = await this.mongomodels.student.findByIdAndUpdate(id, data, {new: true});
            if (student) return student;
        } catch (err) {
            if (err.code === 11000) return { error: "Student already exist", code: 409 };

            console.error("[updateStudent]", err);
            return { error: "Server error occured, please try again", code: 500 };
        }

        return { error: "Student not found", code: 404 };
    }

    /**
     * @desc Delete student
     */
    async deleteStudent({__auth, id}){
        let student = await this.mongomodels.student.findByIdAndDelete(id);
        if(!student) return { error: "Student not found", code: 404 };
    }

    /**
     * @desc Enroll student in classroom
     */
    async enrollStudent({__auth, studentId, classroomId}){
        const data = { studentId, classroomId };

        // Validation
        let result = await this.validators.student.enrollStudent(data);
        if(result) return { errors: result };

        let student = await this.mongomodels.student.findById(studentId);
        if(!student) return { error: "Student not found", code: 404 };

        const classroom = await this.mongomodels.classroom.findById(classroomId);
        if(!classroom) return { error: "Classroom not found", code: 404 };

        if(student.classroomId && classroomId === student.classroomId.toString()) {
            return { error: "Student already enrolled in classroom", code: 409 };
        }

        // TODO - can check for classroom capacity

        student.classroomId = classroomId;
        student.status = "ACTIVE";
        await student.save();

        return student;
    }

    /**
     * @desc Transfer student to another school
     */
    async transferStudent({__auth, studentId, targetSchoolId}){
        const data = { studentId, targetSchoolId };

        // Validation
        let result = await this.validators.student.transferStudent(data);
        if(result) return { errors: result };

        let student = await this.mongomodels.student.findById(studentId);
        if(!student) return { error: "Student not found", code: 404 };

        if(targetSchoolId === student.schoolId.toString()) {
            return { error: "Transfer cannot be within same school", code: 422 };
        }

        const school = await this.mongomodels.school.findById(targetSchoolId);
        if(!school) return { error: "Target School not found", code: 404 };

        const studentNewRecord = {
            firstName: student.firstName,
            lastName: student.lastName,
            email: student.email,
            phone: student.phone,
            gender: student.gender,
            dateOfBirth: student.dateOfBirth,
            status: "ACTIVE",
            schoolId: targetSchoolId,
            createdBy: __auth.userId
        };

        // TODO - Use DB transaction for atomic updates
        await this.mongomodels.student.updateOne(
            { _id: student._id },
            {
                $set: { status: "TRANSFERRED" },
                $unset: { email: 1 }
            }
        );

        const newStudent = await this.mongomodels.student.create(studentNewRecord);
        return newStudent;
    }

}