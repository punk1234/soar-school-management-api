const hashHelper = require("../../_common/hash.helper");

module.exports = class UserManager { 

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.tokenManager        = managers.token;
        this.usersCollection     = "users";
        this.httpExposed         = ['createUser'];
    }

    /**
     * @desc Create user by superAdmin (create both superAdmin & schoolAdmin)
     */
    async createUser({__auth, name, email, password, role, schoolId}){
        let user = {
            name: name?.trim(),
            email,
            password,
            role: role ?? "schoolAdmin",
            schoolId
        };

        let result = await this.validators.User.createUser(user);
        if(result) return { errors: result };

        if ((role === "superAdmin" && schoolId) || (role === "schoolAdmin" && !schoolId)) {
            return { error: "Invalid role with school combination", code: 422 };
        }

        if (schoolId) {
            const schoolExist = await this.mongomodels.School.exists({ _id: schoolId });
            if (!schoolExist) return { error: "School not found", code: 404 };
        }

        user.password = await hashHelper.hash(password);

        try {
            user = await this.mongomodels.User.create(user);
        } catch (err) {console.error(err)
            if (err.code === 11000) {
                return { error: "User already exists", code: 409 };
            }
        }

        return user;
    }

}
