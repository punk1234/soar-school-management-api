module.exports = class SchoolManager { 

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.httpExposed         = ['post=createSchool', 'get=getSchool', 'get=listSchools', 'patch=updateSchool', 'delete=deleteSchool'];
    }

    /**
     * @desc Create school (only superAdmins)
     */
    async createSchool({__auth, __superAdminOnly, name, address, phone, email, principalName}){
        const data = {
            name: name?.trim(),
            address: address?.trim(),
            phone,
            email,
            principalName: principalName?.trim(),
            createdBy: __auth.userId
        };

        let result = await this.validators.school.createSchool(data);
        if(result) return { errors: result };

        return this.mongomodels.school.create(data).catch (err => {
            if (err.code === 11000) return { error: "School with name already exists!", code: 409 };

            console.error("[createSchool]", err);
            return { error: "Server error occured, please try again", code: 500 };
        });
    }

    /**
     * @desc Get school by ID
     */
    async getSchool({__auth, id}){
        const result = await this.validators.school.getSchool({id});
        if(result) return { errors: result };

        if(__auth.role === "schoolAdmin" && id !== __auth.school) {
            return { error: "Forbidden", code: 403 };
        }

        let school = await this.mongomodels.school.findById(id);
        if(!school) return { error: "School not found", code: 404 };

        return school;
    }

    async listSchools({__auth, page = 1, limit = 20}){
        const query = {};

        if (__auth.role === "schoolAdmin") query._id = __auth.school;

        const [records, total] = await Promise.all([
            this.mongomodels.school.find(query)
                .skip((page - 1) * limit)
                .limit(limit)
                .sort({ createdAt: -1 }),
            this.mongomodels.school.countDocuments(query)
        ]);

        return { records, total, __auth };
    }

    /**
     * @desc Update school
     */
    async updateSchool({__auth, __superAdminOnly, id, name, address, phone, email, principalName}){
        const data = {
            name: name?.trim(),
            address: address?.trim(),
            phone,
            email,
            principalName: principalName?.trim()
        };

        // Clean undefined properties to allow partial updates
        Object.keys(data).forEach(key => data[key] === undefined && delete data[key]);

        // Validation
        let result = await this.validators.school.updateSchool(data);
        if(result) return result;

        let school = null;

        try {
            school = await this.mongomodels.school.findByIdAndUpdate(id, data, {new: true});
        } catch (err) {
            if (err.code === 11000) return { error: "School with name already exists!", code: 409 };

            console.error("[updateSchool]", err);
            return { error: "Server error occured, please try again", code: 500 };
        }

        if(!school) return { error: "School not found", code: 404 };
        return school;
    }

    async deleteSchool({__auth, __superAdminOnly, id}){
        let result = await this.validators.school.deleteSchool({id});
        if(result) return { errors: result };

        // Clean-up related classrooms, students & users
        await this.mongomodels.student.deleteMany({ schoolId: id });
        await this.mongomodels.classroom.deleteMany({ schoolId: id });
        await this.mongomodels.user.deleteMany({ schoolId: id });

        let school = await this.mongomodels.school.findByIdAndDelete(id);
        if(!school) return { error: "School not found", code: 404 };
    }

}