module.exports = ({ meta, config, managers }) =>{
    return ({req, res, next})=>{
        if(req.decoded.role !== "superAdmin"){
            return managers.responseDispatcher.dispatch(res, {msg: 'Forbidden', code:403});
        }

        next(req.decoded);
    }
}