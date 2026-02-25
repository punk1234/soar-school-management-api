const mongoose = require("mongoose");

const schema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String,
        required: true,
        select: false
    },
    name: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ["superAdmin", "schoolAdmin"],
        default: "schoolAdmin"
    },
    schoolId: {
        // Only populated for schoolAdmin role
        type: mongoose.Schema.Types.ObjectId,
        ref: "schools",
        required: false
    },
    isActive: {
        type: Boolean,
        default: true
    }
},
{
    timestamps: true,
    versionKey: false,
    toJSON: {
        transform: function (doc, ret) {
            delete ret._id;
            delete ret.password;
            ret.id = doc._id;
        }
    }
});

module.exports = mongoose.model("users", schema);