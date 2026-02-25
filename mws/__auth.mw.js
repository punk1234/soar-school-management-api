const md5        = require('md5');

module.exports = ({ meta, config, managers, cache }) =>{
    return async ({req, res, next})=>{
        if(!req.headers.authorization){
            return managers.responseDispatcher.dispatch(res, {msg: 'Unauthorized', code:401});
        }

        let decoded = null;
        const authToken = req.headers.authorization.split(' ')[1];

        try {
            decoded = managers.token.verifyLongToken({token: authToken});
            if(!decoded){
                return managers.responseDispatcher.dispatch(res, {msg: 'Unauthorized', code: 401});
            };

            const isTokenBlacklisted = await cache.key.get({ key: `blacklist:${md5(authToken)}` });
            if(isTokenBlacklisted) {
                return managers.responseDispatcher.dispatch(res, {msg: 'Unauthorized', code: 401});
            }
        } catch(err){
            return managers.responseDispatcher.dispatch(res, {msg: 'Unauthorized', code: 401});
        }

        req.decoded = decoded;
        next(decoded);
    }
}