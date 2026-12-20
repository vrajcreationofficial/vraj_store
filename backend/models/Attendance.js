const mongoose = require("mongoose");

// =====================================================
// EMPLOYEE SCHEMA
// =====================================================

const employeeSchema = new mongoose.Schema(
  {
    employeeCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    mobile: {
      type: String,
      trim: true,
      default: "",
    },

    designation: {
      type: String,
      trim: true,
      default: "",
    },

    department: {
      type: String,
      trim: true,
      default: "",
    },

    joiningDate: {
      type: String,
      required: true,
    },

    // Encrypted face descriptor

    faceTemplate: {
      type: String,
      default: null,
      select: false,
    },

    faceRegistered: {
      type: Boolean,
      default: false,
    },

    faceConsentAt: {
      type: Date,
      default: null,
    },

    active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Never return face template in normal responses

employeeSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.faceTemplate;
    delete ret.__v;

    return ret;
  },
});

// =====================================================
// ATTENDANCE EDIT HISTORY
// =====================================================

const editHistorySchema = new mongoose.Schema(
  {
    editedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    editedAt: {
      type: Date,
      default: Date.now,
    },

    reason: {
      type: String,
      required: true,
      trim: true,
    },

    before: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    after: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },
  {
    _id: false,
  }
);

// =====================================================
// ATTENDANCE SCHEMA
// =====================================================

const attendanceSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AttendanceEmployee",
      required: true,
    },

    date: {
      type: String,
      required: true,
    },

    punchIn: {
      type: Date,
      default: null,
    },

    punchOut: {
      type: Date,
      default: null,
    },

    manualStatus: {
      type: String,
      enum: ["Absent", "Leave", null],
      default: null,
    },

    remark: {
      type: String,
      trim: true,
      default: "",
    },

    punchInMethod: {
      type: String,
      enum: ["Face", "Manual", null],
      default: null,
    },

    punchOutMethod: {
      type: String,
      enum: ["Face", "Manual", null],
      default: null,
    },

    markedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Previous attendance details for audit

    editHistory: {
      type: [editHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// =====================================================
// INDEXES
// =====================================================

// Only one attendance record per employee per day

attendanceSchema.index(
  {
    employeeId: 1,
    date: 1,
  },
  {
    unique: true,
  }
);

// Monthly and daily report index

attendanceSchema.index({
  date: 1,
});

// =====================================================
// MODELS
// =====================================================

const Employee =
  mongoose.models.AttendanceEmployee ||
  mongoose.model(
    "AttendanceEmployee",
    employeeSchema
  );

const Attendance =
  mongoose.models.Attendance ||
  mongoose.model(
    "Attendance",
    attendanceSchema
  );

module.exports = {
  Employee,
  Attendance,
};