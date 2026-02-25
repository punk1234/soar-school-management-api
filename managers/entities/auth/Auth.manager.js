const md5        = require('md5');
const hashHelper = require('../../_common/hash.helper');

module.exports = class AuthManager { 

    constructor({utils, cache, config, cortex, managers, validators, mongomodels}={}){
        this.cache               = cache;
        this.config              = config;
        this.cortex              = cortex;
        this.validators          = validators; 
        this.mongomodels         = mongomodels;
        this.tokenManager        = managers.token;
        this.httpExposed         = ['login', 'logout'];
    }

    /**
     * @desc Login via email & password
     */
    async login({__loginRateLimit, __headers, email, password}){
        const data = {email: email?.toLowerCase(), password};

        let result = await this.validators.auth.login(data);
        if(result) return { errors: result };

        let user = await this.mongomodels.user.findOne({email: email.toLowerCase()}).select('+password');
        if(!user) return { error: "Invalid Credentials", code: 401 };

        const isValidPassword = await hashHelper.verify(password, user.password);
        if(!isValidPassword) return { error: 'Invalid Credentials', code: 401 };

        if(!user.isActive) {
            return { error: "Account has been disabled", code: 422 };
        }

        // Clean-up rate-limit tracker on successful login
        const ip = __headers['x-forwarded-for'] || __headers.connection.remoteAddress;
        const key = `rate_limit:${ip}:${data.email}`;
        this.cache.key.delete({key}).catch(console.error);

        // Generate auth token
        const token = this.tokenManager.genLongToken({
            userId: user._id, 
            role: user.role,
            school: user.schoolId,
        });

        return { user, token };
    }

    /**
     * @desc Logout via auth-token
     */
    async logout({__auth, __superAdminOnly, __headers}){
        const authToken = __headers.authorization.split(' ')[1];
        const blacklistTokenKey = `blacklist:${md5(authToken)}`;
        const blacklistSecondsTTL = Math.floor(__auth.exp - (Date.now()/1000));

        if(blacklistSecondsTTL > 0) {
            await this.cache.key.set({key: blacklistTokenKey, data: "1", ttl: blacklistSecondsTTL}).catch();
        }
    }

}