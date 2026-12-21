const mongoose = require("mongoose");

// =====================================================
// PAYMENT RATE SCHEMA
// =====================================================

const wageRateSchema = new mongoose.Schema(
  {
    effectiveDate: {
      type: String,
      required: true,
    },

    dailyWagePaise: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
    },

    updatedAt: {
      type: Date,
      default: Date.now,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    _id: false,
  }
);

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

    // =================================================
    // DAILY PAYMENT RATE HISTORY
    // =================================================

    wageRates: {
      type: [wageRateSchema],
      default: [],
    },

    // =================================================
    // ENCRYPTED FACE DATA
    // =================================================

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

// =====================================================
// PROTECT FACE DATA IN JSON RESPONSE
// =====================================================

employeeSchema.set("toJSON", {
  transform: (doc, ret) => {
    delete ret.faceTemplate;

    delete ret.__v;

    return ret;
  },
});

// =====================================================
// ADVANCE PAYMENT SCHEMA
// =====================================================

const advancePaymentSchema = new mongoose.Schema(
  {
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isInteger,
    },

    remark: {
      type: String,
      default: "",
      trim: true,
    },

    paidAt: {
      type: Date,
      default: Date.now,
    },

    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    _id: true,
  }
);

// =====================================================
// ATTENDANCE EDIT HISTORY SCHEMA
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

    // =================================================
    // PUNCH IN / PUNCH OUT
    // =================================================

    punchIn: {
      type: Date,
      default: null,
    },

    punchOut: {
      type: Date,
      default: null,
    },

    // =================================================
    // ATTENDANCE STATUS
    // =================================================

    manualStatus: {
      type: String,
      enum: [
        "Absent",
        "Leave",
        null,
      ],
      default: null,
    },

    remark: {
      type: String,
      trim: true,
      default: "",
    },

    // =================================================
    // ATTENDANCE METHOD
    // =================================================

    punchInMethod: {
      type: String,
      enum: [
        "Face",
        "Manual",
        null,
      ],
      default: null,
    },

    punchOutMethod: {
      type: String,
      enum: [
        "Face",
        "Manual",
        "Auto", 
        null,
      ],
      default: null,
    },

    // =================================================
    // ADMIN DETAILS
    // =================================================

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

    // =================================================
    // DAILY ADVANCE PAYMENTS
    // =================================================

    advancePayments: {
      type: [advancePaymentSchema],
      default: [],
    },

    // =================================================
    // ATTENDANCE EDIT HISTORY
    // =================================================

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
// DATABASE INDEXES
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

// Daily and monthly report filtering

attendanceSchema.index({
  date: 1,
});

// =====================================================
// EXPORT EMPLOYEE MODEL
// =====================================================

const Employee =
  mongoose.models.AttendanceEmployee ||
  mongoose.model(
    "AttendanceEmployee",
    employeeSchema
  );

// =====================================================
// EXPORT ATTENDANCE MODEL
// =====================================================

const Attendance =
  mongoose.models.Attendance ||
  mongoose.model(
    "Attendance",
    attendanceSchema
  );

// =====================================================
// MODULE EXPORTS
// =====================================================

module.exports = {
  Employee,
  Attendance,
};