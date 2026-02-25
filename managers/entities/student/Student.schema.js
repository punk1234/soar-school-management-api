module.exports = {
    createStudent: [
        { model: 'schoolId', required: true },
        { model: 'firstName', required: true },
        { model: 'lastName', required: true },
        { model: 'gender', required: true },
        { model: 'email', required: false },
        { model: 'phone', required: false },
        { model: 'dateOfBirth', required: false },
        { model: 'enrollmentDate', required: false },
        { model: 'classroomId', required: false },
    ],
    updateStudent: [
        { model: 'firstName', required: false },
        { model: 'lastName', required: false },
        { model: 'email', required: false },
        { model: 'phone', required: false },
        { model: 'gender', required: false },
        { model: 'dateOfBirth', required: false },
        { model: 'status', required: false },
    ],
    getStudent: [
        { model: 'id', required: true },
    ],
    deleteStudent: [
        { model: 'id', required: true },
    ],
    enrollStudent: [
        { model: 'studentId', required: true },
        { model: 'classroomId', required: true },
    ],
    transferStudent: [
        { model: 'studentId', required: true },
        { model: 'targetSchoolId', required: true },
    ]
}