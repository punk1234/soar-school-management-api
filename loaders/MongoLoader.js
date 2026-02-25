const hashHelper = require('../managers/_common/hash.helper');
const loader = require('./_common/fileLoader');

module.exports = class MongoLoader {
    constructor({ schemaExtension }){
        this.schemaExtension = schemaExtension
    }

    load(){
        /** load Mongo Models */
        const models = loader(`./managers/entities/**/*.${this.schemaExtension}`);
        if (process.env.ENV !== "test") MongoLoader.seedSuperAdmin(models.User);

        return models;
    }

    static async seedSuperAdmin(userModel) {
        try {
            const adminExists = await userModel.findOne({ role: 'superAdmin' });
            if (adminExists) return;

            await userModel.create({
                name:     'Super Admin',
                email:    process.env.SUPERADMIN_EMAIL,
                password: await hashHelper.hash(process.env.SUPERADMIN_PASSWORD),
                role:     'superAdmin',
            });

            console.info('Superadmin seeded');
        } catch(err) {
            console.error("[seedSuperAdmin] failed with error", err);
        }
    }
}