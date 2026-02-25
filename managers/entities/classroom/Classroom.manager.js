module.exports = class ClassroomManager { 

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.httpExposed         = ['post=createClassroom', 'get=getClassroom', 'get=listClassrooms', 'patch=updateClassroom', 'delete=deleteClassroom'];
    }

    async createClassroom({__auth, name, capacity, resources, schoolId}){
        let classroom = {
            name: name?.trim(),
            capacity,
            resources,
            schoolId,
            createdBy: __auth.userId
        };

        // Validation
        let result = await this.validators.Classroom.createClassroom(classroom);
        if(result) return { errors: result };

        // Not able to handle this Pine-apple "gt: 1" did not workd!
        if(capacity != undefined && capacity < 1) return { error: "Capacity must be atleast 1" };
        if(resources.length !== new Set(resources).size) {
            return { error: "Resources has duplicates" };
        }

        const schoolExist = await this.mongomodels.School.exists({ _id: schoolId });
        if (!schoolExist) return { error: "School not found", code: 404 };

        let createdClassroom = null;

        try {
            createdClassroom = await this.mongomodels.Classroom.create(classroom);
        } catch (err) {
            if (err.code === 11000) {
                return { error: "Classroom already exist in school", code: 409 };
            }
        }

        return createdClassroom;
    }

    async getClassroom({__auth, id}){
        let classroom = await this.mongomodels.Classroom.findById(id).populate("schoolId");
        if(!classroom) return { error: "Classroom not found", code: 404 };

        return classroom;
    }

    async listClassrooms({__auth, page, limit, schoolId}){
        const query = {};

        // TODO - validate inputs for GET requests
        page = Number(page || 1);
        limit = Number(limit || 20);

        if(schoolId) query.schoolId = schoolId;

        const [records, total] = await Promise.all([
            this.mongomodels.Classroom.find(query)
                .skip((page - 1) * limit)
                .limit(limit)
                .sort({ schoolId: 1, name: 1 }), // leverage index
            this.mongomodels.Classroom.countDocuments(query)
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

        let result = await this.validators.Classroom.updateClassroom(data);
        if(result) return { errors: result };

        // Not able to handle this Pine-apple "gt: 1" did not workd!
        if(capacity != undefined && capacity < 1) return { error: "Capacity must be atleast 1" };
        if(resources && resources.length !== new Set(resources).size) {
            return { error: "Resources has duplicates" };
        }

        try {
            const classroom = await this.mongomodels.Classroom.findByIdAndUpdate(id, data, {new: true});
            if (classroom) return classroom;
        } catch (err) {
            if (err.code === 11000) return { error: "Classroom already exist in school", code: 409 };
            // log error & throw error
        }

        return { error: "Classroom not found", code: 404 };
    }

    async deleteClassroom({__auth, id}){
        let result = await this.validators.Classroom.deleteClassroom({id});
        if(result) return { errors: result };

        // Can also delete students related to class
        let classroom = await this.mongomodels.Classroom.findByIdAndDelete(id);
        if(!classroom) return { error: "Classroom not found", code: 404 };
    }

}