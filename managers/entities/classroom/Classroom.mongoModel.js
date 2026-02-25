const mongoose = require("mongoose");

const schema = new mongoose.Schema({
    name: { type: String, required: true },
    capacity: { type: Number },
    resources: [{ type: String }],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "users" },
    schoolId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "schools",
        required: true
    },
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

// compound index: classroom names must be unique per school
// (two different schools can have "Class A", same school cannot)
schema.index({ schoolId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model("classrooms", schema);