const mongoose = require("mongoose");

const schema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true
    },
    address: { type: String },
    phone: { type: String },
    email: { type: String },
    principalName: { type: String },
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

module.exports = mongoose.model("schools", schema);