module.exports = class SchoolManager { 

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.httpExposed         = ['post=createSchool', 'get=getSchool', 'get=listSchools', 'patch=updateSchool', 'delete=deleteSchool'];
    }

    async createSchool({__auth, __superAdminOnly, name, address, phone, email, principalName}){
        const data = {
            name: name?.trim(),
            address: address?.trim(),
            phone,
            email,
            principalName: principalName?.trim(),
            createdBy: __auth.userId
        };

        let result = await this.validators.School.createSchool(data);
        if(result) return { errors: result };

        const newSchool = new this.mongomodels.School(data);

        try {
            await newSchool.save();
        } catch (err) {
            if (err.code === 11000) return { error: "School with name already exists!", code: 409 };
        }

        return newSchool;
    }

    async getSchool({__auth, id}){
        const result = await this.validators.School.getSchool({id});
        if(result) return { errors: result };

        let school = await this.mongomodels.School.findById(id);
        if(!school) return { error: "School not found", code: 404 };

        return school;
    }

    async listSchools({__auth, page = 1, limit = 20}){
        const query = {};

        if (__auth.role === "schoolAdmin") query._id = __auth.school;

        const [records, total] = await Promise.all([
            this.mongomodels.School.find(query)
                .skip((page - 1) * limit)
                .limit(limit)
                .sort({ createdAt: -1 }),
            this.mongomodels.School.countDocuments(query)
        ]);

        return { records, total, __auth };
    }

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
        let result = await this.validators.School.updateSchool(data);
        if(result) return result;

        let school = null;

        try {
            school = await this.mongomodels.School.findByIdAndUpdate(id, data, {new: true});
            // [FUTURE-IMPROVEMENT] Log audit-trails for who updated record
        } catch (err) {
            if (err.code === 11000) {
                return { error: "School with name already exists!", code: 409 };
            }
        }

        if(!school) return { error: "School not found", code: 404 };
        return school;
    }

    async deleteSchool({__auth, __superAdminOnly, id}){
        let result = await this.validators.School.deleteSchool({id});
        if(result) return { errors: result };

        let school = await this.mongomodels.School.findByIdAndDelete(id);
        if(!school) return { error: "School not found", code: 404 };

        return { ok: true};
    }

}