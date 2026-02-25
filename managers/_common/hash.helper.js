const bcrypt = require('bcrypt');

module.exports = {
    hash: async (value, rounds=10)=> {
        const salt = await bcrypt.genSalt(rounds);
        return bcrypt.hash(value, salt);
    },

    verify: (value, hash)=> {
        return bcrypt.compare(value, hash);
    }
}