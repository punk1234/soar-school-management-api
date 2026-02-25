module.exports = class ClassroomManager { 

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.httpExposed         = ['post=createClassroom', 'get=getClassroom', 'get=listClassrooms', 'patch=updateClassroom', 'delete=deleteClassroom'];
    }

    /**
     * @desc Create classroom
     */
    async createClassroom({__auth, name, capacity, resources, schoolId}){
        let classroom = {
            name: name?.trim(),
            capacity,
            resources,
            schoolId,
            createdBy: __auth.userId
        };

        if (__auth.role === "schoolAdmin" && __auth.school !== schoolId) {
            return { error: "Forbidden", code: 403 };
        }

        // Validation
        let result = await this.validators.classroom.createClassroom(classroom);
        if(result) return { errors: result };

        if(capacity != undefined && capacity < 1) return { error: "Capacity must be atleast 1" };
        if(resources.length !== new Set(resources).size) {
            return { error: "Resources has duplicates" };
        }

        const schoolExist = await this.mongomodels.school.exists({ _id: schoolId });
        if (!schoolExist) return { error: "School not found", code: 404 };

        let createdClassroom = null;

        try {
            createdClassroom = await this.mongomodels.classroom.create(classroom);
        } catch (err) {
            if (err.code === 11000) return { error: "Classroom already exist in school", code: 409 };

            console.error("[createClassroom]", err);
            return { error: "Server error occured, please try again", code: 500 };
        }

        return createdClassroom;
    }

    /**
     * @desc Get classroom by ID
     */
    async getClassroom({__auth, id}){
        let result = await this.validators.classroom.getClassroom({id});
        if(result) return { errors: result };

        let classroom = await this.mongomodels.classroom.findById(id);
        if(!classroom) return { error: "Classroom not found", code: 404 };

        if (__auth.role === "schoolAdmin" && __auth.school !== classroom.schoolId.toString())
            return { error: "Forbidden", code: 403 };

        return classroom;
    }

    async listClassrooms({__auth, page, limit, schoolId}){
        const query = {};

        if (__auth.role === "schoolAdmin" && schoolId && schoolId !== __auth.school)
            return { error: "Forbidden", code: 403 };

        page = Number(page || 1);
        limit = Number(limit || 20);

        if(schoolId) query.schoolId = schoolId;

        const [records, total] = await Promise.all([
            this.mongomodels.classroom.find(query)
                .skip((page - 1) * limit)
                .limit(limit)
                .sort({ schoolId: 1, name: 1 }), // LEVERAGE INDEX
            this.mongomodels.classroom.countDocuments(query)
        ]);

        return { records, total };
    }

    async updateClassroom({__auth, id, name, capacity, resources, schoolId}){
        let data = {
            name: name?.trim(),
            capacity,
            resources
        };

        if (schoolId != undefined) {
            return { error: "School cannot be changed for a classroom", code: 422 };
        }

        // Clean undefined properties to allow partial updates
        Object.keys(data).forEach(key => data[key] === undefined && delete data[key]);

        let result = await this.validators.classroom.updateClassroom(data);
        if(result) return { errors: result };

        if(capacity != undefined && capacity < 1) return { error: "Capacity must be atleast 1" };
        if(resources && resources.length !== new Set(resources).size) {
            return { error: "Resources has duplicates" };
        }

        // Handle schoolAdmin access
        if (__auth.role === "schoolAdmin") {
            const foundClassroom = await this.mongomodels.classroom.findById(id);
            if(!foundClassroom) return { error: "Classroom not found", code: 404 }; 
            if(foundClassroom.schoolId.toString() !== __auth.school) {
                return { error: "Forbidden", code: 403 };
            }
        }

        try {
            const classroom = await this.mongomodels.classroom.findByIdAndUpdate(id, data, {new: true});
            if (classroom) return classroom;
        } catch (err) {
            if (err.code === 11000) return { error: "Classroom already exist in school", code: 409 };

            console.error(`[updateClassroom]`, err);
            return { error: "Server error occured, please try again", code: 500 };
        }

        return { error: "Classroom not found", code: 404 };
    }

    async deleteClassroom({__auth, id}){
        let result = await this.validators.classroom.deleteClassroom({id});
        if(result) return { errors: result };

        // Handle schoolAdmin access
        if (__auth.role === "schoolAdmin") {
            const foundClassroom = await this.mongomodels.classroom.findById(id);
            if(!foundClassroom) return { error: "Classroom not found", code: 404 }; 
            if(foundClassroom.schoolId.toString() !== __auth.school) {
                return { error: "Forbidden", code: 403 };
            }
        }

        // Can also delete students related to class
        let classroom = await this.mongomodels.classroom.findByIdAndDelete(id);
        if(!classroom) return { error: "Classroom not found", code: 404 };
    }

}