const mongoose = require("mongoose");

const schema = new mongoose.Schema({
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    // Keeping it simple (but should be unique per school)
    email: {
        type: String,
        unique: true,
        sparse: true,
        required: false
    },
    phone: { type: String },
    gender: {
        type: String,
        enum: ["M", "F", "O"], // "O" is for OTHERS
        required: true
    },
    dateOfBirth: { type: Date },
    enrollmentDate: { type: Date, default: Date.now },
    status: {
        type: String,
        enum: ["ACTIVE", "TRANSFERRED", "GRADUATED", "INACTIVE"],
        default: "ACTIVE"
    },
    classroomId: {
        type: mongoose.Schema.Types.ObjectId,
        index: true,
        ref: "classrooms"
    },
    schoolId: {
        type: mongoose.Schema.Types.ObjectId,
        index: true,
        ref: "schools",
        required: true
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "users" }
},
{
    timestamps: true,
    versionKey: false,
    toJSON: {
        transform: function (doc, ret) {
            delete ret._id;
            ret.id = doc._id;
        }
    }
});

module.exports = mongoose.model("students", schema);