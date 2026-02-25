module.exports = ({ meta, config, managers }) =>{
    return ({req, res, next})=>{
        if(!req.headers.authorization){
            console.log('token required but not found');
            return managers.responseDispatcher.dispatch(res, {ok: false, code:401, errors: 'unauthorized'});
        }

        let decoded = null;
        const token = req.headers.authorization.split(' ')[1];

        try {
            decoded = managers.token.verifyLongToken({token});
            if(!decoded){
                console.log('failed to decode-1');
                return managers.responseDispatcher.dispatch(res, {ok: false, code:401, errors: 'unauthorized'});
            };
        } catch(err){
            console.log('failed to decode-2');
            return managers.responseDispatcher.dispatch(res, {ok: false, code:401, errors: 'unauthorized'});
        }
        next(decoded);
    }
}