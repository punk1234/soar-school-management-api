module.exports = {
    createClassroom: [
        { model: 'name', required: true },
        { model: 'capacity', required: false },
        { model: 'resources', required: false },
        { model: 'schoolId', required: true },
    ],
    updateClassroom: [
        { model: 'name', required: false },
        { model: 'capacity', required: false },
        { model: 'resources', required: false },
    ],
    getClassroom: [
        { model: 'id', required: true },
    ],
    deleteClassroom: [
        { model: 'id', required: true },
    ],
}