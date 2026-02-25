module.exports = ({ meta, config, managers, cache }) =>{
    const limit = 10; // requests
    const window = 900; // seconds (15 minutes)

    return async ({req, res, next})=>{
        if(!req.body.email) return next();

        const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
        const key = `rate_limit:${ip}:${req.body.email.toLowerCase()}`;

        try {
            // Simple fixed window counter using Redis
            let current = await cache.key.get({ key });
            if(!current){
                await cache.key.set({ key, data: 1, ttl: window });
                return next();
            }

            if(parseInt(current) >= limit){
                return managers.responseDispatcher.dispatch(res, { msg: "Too many requests", code: 429 });
            }

            // Increment
             await cache.key.incr({ key });
             next();

        } catch(err){
            console.error("RateLimitError", err);
            // Fail open if redis down? Or fail closed? Fail open for now.
            next();
        }
    }
}