const express = require("express");
const mongoose = require("mongoose");
const crypto = require("node:crypto");

const protect = require("../middleware/authMiddleware");

const {
  Employee,
  Attendance,
} = require("../models/Attendance");

const router = express.Router();

// =====================================================
// CONFIGURATION
// =====================================================

const SHIFT_START = "10:00:00";

const SHIFT_END = "18:00:00";

const FULL_DAY_MINUTES = 480;

const HALF_DAY_MINUTES = 240;

const PUNCH_COOLDOWN_MINUTES = 5;

const FACE_MATCH_THRESHOLD = 0.5;

const FACE_MATCH_MARGIN = 0.05;

// =====================================================
// AUTHENTICATION
// =====================================================

router.use(protect);

router.use((req, res, next) => {
  if (req.user?.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Admin access required.",
    });
  }

  next();
});

// =====================================================
// ERROR HANDLING
// =====================================================

const fail = (message, status = 400) => {
  const error = new Error(message);

  error.status = status;

  throw error;
};

let indexesPromise;

const ensureIndexes = () => {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      Employee.createIndexes(),

      Attendance.createIndexes(),
    ]).catch((error) => {
      indexesPromise = null;

      throw error;
    });
  }

  return indexesPromise;
};

const handle = (fn) => async (req, res) => {
  try {
    await ensureIndexes();

    await fn(req, res);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,

        message:
          "Employee code or attendance record already exists.",
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,

        message: "Invalid attendance details.",
      });
    }

    const status = error.status || 500;

    if (status >= 500) {
      console.error(
        "ATTENDANCE ERROR:",
        error.name,
        error.code || "",
        error.status === 500
          ? error.message
          : ""
      );
    }

    res.status(status).json({
      success: false,

      message:
        status < 500
          ? error.message
          : "Attendance server error.",
    });
  }
};

// =====================================================
// COMMON HELPERS
// =====================================================

const cleanText = (value) =>
  typeof value === "string"
    ? value.trim()
    : "";

// =====================================================
// VALIDATE MONGODB ID
// =====================================================

const validateId = (id) => {
  if (
    typeof id !== "string" ||
    !/^[a-fA-F0-9]{24}$/.test(id) ||
    !mongoose.Types.ObjectId.isValid(id)
  ) {
    fail("Invalid employee ID.");
  }
};

// =====================================================
// INDIAN DATE AND TIME
// =====================================================

const getToday = () => {
  const parts = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: "Asia/Kolkata",

      year: "numeric",

      month: "2-digit",

      day: "2-digit",
    }
  ).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [
      type,
      value,
    ])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

// =====================================================
// VALIDATE DATE
// =====================================================

const isValidDate = (date) => {
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return false;
  }

  const parsed = new Date(
    `${date}T00:00:00.000Z`
  );

  if (
    Number.isNaN(parsed.getTime())
  ) {
    return false;
  }

  return (
    parsed.toISOString().slice(0, 10) ===
    date
  );
};

const validateDate = (date) => {
  if (!isValidDate(date)) {
    fail("Invalid attendance date.");
  }

  if (date > getToday()) {
    fail(
      "Future attendance is not allowed."
    );
  }
};

// =====================================================
// SHIFT TIMING
// =====================================================

const getShiftStart = (date) =>
  new Date(
    `${date}T${SHIFT_START}+05:30`
  );

const getShiftEnd = (date) =>
  new Date(
    `${date}T${SHIFT_END}+05:30`
  );

const addDays = (date, days) => {
  const value = new Date(
    `${date}T00:00:00.000Z`
  );

  value.setUTCDate(
    value.getUTCDate() + days
  );

  return value
    .toISOString()
    .slice(0, 10);
};

// =====================================================
// ATTENDANCE STATUS CALCULATION
// =====================================================

const calculateStatus = (record, date) => {
  const now = new Date();

  const shiftStart = getShiftStart(date);

  const shiftEnd = getShiftEnd(date);

  // ABSENT / LEAVE

  if (
    record?.manualStatus === "Absent" ||
    record?.manualStatus === "Leave"
  ) {
    return {
      status: record.manualStatus,

      workingMinutes: 0,

      attendanceDays: 0,
    };
  }

  // NO ATTENDANCE

  if (!record?.punchIn) {
    return {
      status:
        now >= shiftEnd
          ? "Absent"
          : "Pending",

      workingMinutes: 0,

      attendanceDays: 0,
    };
  }

  // MISSING PUNCH OUT

  if (!record.punchOut) {
    return {
      status:
        now >= shiftEnd
          ? "Missing Punch Out"
          : "Punched In",

      workingMinutes: 0,

      attendanceDays: 0,
    };
  }

  const punchIn = new Date(record.punchIn);

  const punchOut = new Date(record.punchOut);

  // Count time only between 10 AM and 6 PM

  const start = Math.max(
    punchIn.getTime(),

    shiftStart.getTime()
  );

  const end = Math.min(
    punchOut.getTime(),

    shiftEnd.getTime()
  );

  const workingMinutes = Math.min(
    FULL_DAY_MINUTES,

    Math.max(
      0,

      Math.floor(
        (end - start) / 60000
      )
    )
  );

  // FULL DAY

  if (
    workingMinutes >= FULL_DAY_MINUTES
  ) {
    return {
      status: "Present",

      workingMinutes,

      attendanceDays: 1,
    };
  }

  // HALF DAY

  if (
    workingMinutes >= HALF_DAY_MINUTES
  ) {
    return {
      status: "Half Day",

      workingMinutes,

      attendanceDays: 0.5,
    };
  }

  // SHORT HOURS

  return {
    status: "Short Hours",

    workingMinutes,

    attendanceDays: 0,
  };
};

// =====================================================
// PAYMENT AMOUNT VALIDATION
// =====================================================

const toPaise = (amount) => {
  const value = String(
    amount ?? ""
  ).trim();

  if (
    !/^\d+(\.\d{1,2})?$/.test(value)
  ) {
    fail(
      "Enter a valid payment amount."
    );
  }

  const paise = Math.round(
    Number(value) * 100
  );

  if (
    !Number.isSafeInteger(paise) ||
    paise <= 0 ||
    paise > 100000000
  ) {
    fail(
      "Invalid payment amount."
    );
  }

  return paise;
};

// =====================================================
// GET EMPLOYEE DAILY WAGE BY DATE
// =====================================================

const getDailyWage = (employee, date) => {
  const rates = Array.from(
    employee.wageRates || []
  )
    .filter(
      (rate) =>
        rate.effectiveDate <= date
    )
    .sort((a, b) =>
      b.effectiveDate.localeCompare(
        a.effectiveDate
      )
    );

  return rates.length > 0
    ? rates[0].dailyWagePaise
    : null;
};

// =====================================================
// CALCULATE PAYMENT
// =====================================================

const calculatePayment = (
  employee,
  record,
  date,
  attendanceResult
) => {
  const result =
    attendanceResult ||
    calculateStatus(record, date);

  const dailyWagePaise =
    getDailyWage(employee, date);

  const workingMinutes = Math.min(
    FULL_DAY_MINUTES,

    Math.max(
      0,

      Number(result.workingMinutes) || 0
    )
  );

  // Actual minutes based payment

  const earnedPaise =
    dailyWagePaise === null
      ? 0
      : Math.round(
          (
            dailyWagePaise *
            workingMinutes
          ) / FULL_DAY_MINUTES
        );

  // Total daily advance

  const advancePayments =
    record?.advancePayments || [];

  const advancePaise =
    advancePayments.reduce(
      (total, payment) =>
        total +
        Number(payment.amountPaise || 0),

      0
    );

  // Remaining balance

  const balancePaise =
    earnedPaise - advancePaise;

  return {
    wageConfigured:
      dailyWagePaise !== null,

    dailyWage:
      dailyWagePaise === null
        ? null
        : dailyWagePaise / 100,

    hourlyWage:
      dailyWagePaise === null
        ? null
        : dailyWagePaise / 100 / 8,

    earnedPaise,

    advancePaise,

    balancePaise,

    earnedAmount:
      earnedPaise / 100,

    advanceAmount:
      advancePaise / 100,

    balanceAmount:
      balancePaise / 100,

    paymentPending:
      result.status === "Punched In" ||
      result.status === "Missing Punch Out" ||
      result.status === "Pending" ||
      (
        workingMinutes > 0 &&
        dailyWagePaise === null
      ),

    advancePayments,
  };
};

// =====================================================
// FACE DESCRIPTOR VALIDATION
// =====================================================

const validateDescriptor = (descriptor) => {
  if (
    !Array.isArray(descriptor) ||
    descriptor.length !== 128
  ) {
    fail(
      "Invalid face descriptor."
    );
  }

  if (
    !descriptor.every(
      (value) =>
        typeof value === "number" &&
        Number.isFinite(value)
    )
  ) {
    fail(
      "Invalid face descriptor values."
    );
  }

  const norm = Math.sqrt(
    descriptor.reduce(
      (sum, value) =>
        sum + value * value,

      0
    )
  );

  if (
    norm <= 0.01 ||
    norm > 10
  ) {
    fail(
      "Invalid face descriptor."
    );
  }

  return descriptor;
};

// =====================================================
// FACE ENCRYPTION KEY
// =====================================================

const getEncryptionKey = () => {
  const key = String(
    process.env.FACE_TEMPLATE_KEY || ""
  ).trim();

  if (
    !/^[a-fA-F0-9]{64}$/.test(key)
  ) {
    fail(
      "FACE_TEMPLATE_KEY is missing or invalid.",
      500
    );
  }

  return Buffer.from(
    key,
    "hex"
  );
};

// =====================================================
// ENCRYPT FACE
// =====================================================

const encryptFace = (descriptor) => {
  const key = getEncryptionKey();

  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  const encrypted = Buffer.concat([
    cipher.update(
      JSON.stringify(descriptor),
      "utf8"
    ),

    cipher.final(),
  ]);

  const tag = cipher.getAuthTag();

  return [
    iv.toString("base64"),

    tag.toString("base64"),

    encrypted.toString("base64"),
  ].join(".");
};

// =====================================================
// DECRYPT FACE
// =====================================================

const decryptFace = (template) => {
  if (
    typeof template !== "string"
  ) {
    throw new Error(
      "Invalid face template."
    );
  }

  const parts = template.split(".");

  if (parts.length !== 3) {
    throw new Error(
      "Invalid encrypted face template."
    );
  }

  const [
    iv,
    tag,
    encrypted,
  ] = parts;

  const decipher =
    crypto.createDecipheriv(
      "aes-256-gcm",

      getEncryptionKey(),

      Buffer.from(iv, "base64")
    );

  decipher.setAuthTag(
    Buffer.from(tag, "base64")
  );

  const decrypted = Buffer.concat([
    decipher.update(
      Buffer.from(
        encrypted,
        "base64"
      )
    ),

    decipher.final(),
  ]);

  return validateDescriptor(
    JSON.parse(
      decrypted.toString("utf8")
    )
  );
};

// =====================================================
// FACE DISTANCE
// =====================================================

const faceDistance = (
  first,
  second
) => {
  let sum = 0;

  for (
    let i = 0;
    i < 128;
    i++
  ) {
    const difference =
      first[i] - second[i];

    sum +=
      difference * difference;
  }

  return Math.sqrt(sum);
};

// =====================================================
// FIND MATCHING FACE
// =====================================================

const findFaceMatch = async (
  descriptor
) => {
  const face =
    validateDescriptor(descriptor);

  getEncryptionKey();

  const employees =
    await Employee.find({
      active: true,

      faceRegistered: true,

      faceConsentAt: {
        $ne: null,
      },

      faceTemplate: {
        $ne: null,
      },
    })
      .select("+faceTemplate")
      .lean();

  const matches = [];

  for (const employee of employees) {
    try {
      const storedFace =
        decryptFace(
          employee.faceTemplate
        );

      const distance =
        faceDistance(
          face,
          storedFace
        );

      const {
        faceTemplate,

        ...safeEmployee
      } = employee;

      matches.push({
        employee: safeEmployee,

        distance,
      });
    } catch {
      fail(
        "Unable to read registered face data. Check FACE_TEMPLATE_KEY.",
        500
      );
    }
  }

  matches.sort(
    (a, b) =>
      a.distance - b.distance
  );

  const best = matches[0];

  const second = matches[1];

  if (
    !best ||
    best.distance >
      FACE_MATCH_THRESHOLD
  ) {
    return null;
  }

  // Reject uncertain face match

  if (
    second &&
    second.distance - best.distance <
      FACE_MATCH_MARGIN
  ) {
    fail(
      "Face match is uncertain. Please try again.",
      409
    );
  }

  return best.employee;
};

// =====================================================
// EMPLOYEE SUMMARY
// =====================================================

const employeeSummary = (employee) => ({
  _id: employee._id,

  employeeCode:
    employee.employeeCode,

  name: employee.name,

  department:
    employee.department,

  designation:
    employee.designation,
});

// =====================================================
// GET ACTIVE EMPLOYEE
// =====================================================

const getEmployee = async (
  id,
  date
) => {
  validateId(id);

  const employee =
    await Employee.findOne({
      _id: id,

      active: true,
    });

  if (!employee) {
    fail(
      "Employee not found.",
      404
    );
  }

  if (
    date &&
    employee.joiningDate > date
  ) {
    fail(
      "Attendance cannot be recorded before joining date."
    );
  }

  return employee;
};

// =====================================================
// CREATE PUNCH IN / PUNCH OUT
// =====================================================

const createPunch = async (
  employee,

  action,

  method,

  adminId,

  minimumGap = 0
) => {
  const date = getToday();

  const now = new Date();

  if (
    employee.joiningDate > date
  ) {
    fail(
      "Employee joining date has not started."
    );
  }

  let attendance;

  // PUNCH IN

  if (action === "in") {
    const existing =
      await Attendance.findOne({
        employeeId: employee._id,

        date,
      });

    if (
      existing?.manualStatus ||
      existing?.punchIn ||
      existing?.punchOut
    ) {
      fail(
        "Attendance already exists for today.",
        409
      );
    }

    // Existing record may contain advance payment

    if (existing) {
      attendance =
        await Attendance.findOneAndUpdate(
          {
            _id: existing._id,

            punchIn: null,

            punchOut: null,

            manualStatus: null,
          },
          {
            $set: {
              punchIn: now,

              punchInMethod: method,

              updatedBy: adminId,
            },
          },
          {
            new: true,

            runValidators: true,
          }
        );

      if (!attendance) {
        fail(
          "Attendance already updated.",
          409
        );
      }
    } else {
      attendance =
        await Attendance.create({
          employeeId: employee._id,

          date,

          punchIn: now,

          punchOut: null,

          punchInMethod: method,

          markedBy: adminId,

          updatedBy: adminId,
        });
    }
  }

  // PUNCH OUT

  else if (action === "out") {
    const latestAllowedPunchIn =
      new Date(
        now.getTime() -
          minimumGap * 60000
      );

    attendance =
      await Attendance.findOneAndUpdate(
        {
          employeeId: employee._id,

          date,

          punchIn: {
            $ne: null,

            $lt: now,

            $lte: latestAllowedPunchIn,
          },

          punchOut: null,

          manualStatus: null,
        },
        {
          $set: {
            punchOut: now,

            punchOutMethod: method,

            updatedBy: adminId,
          },
        },
        {
          new: true,

          runValidators: true,
        }
      );

    if (!attendance) {
      fail(
        "Punch Out not available or already recorded.",
        409
      );
    }
  } else {
    fail(
      "Invalid punch action."
    );
  }

  const result =
    calculateStatus(
      attendance,
      date
    );

  return {
    attendance,

    employee:
      employeeSummary(employee),

    ...result,

    ...calculatePayment(
      employee,
      attendance,
      date,
      result
    ),
  };
};

// =====================================================
// REGISTER EMPLOYEE
// POST /api/attendance/employees
// =====================================================

router.post(
  "/employees",

  handle(async (req, res) => {
    const body = req.body || {};

    const employeeCode =
      cleanText(
        body.employeeCode
      ).toUpperCase();

    const name =
      cleanText(body.name);

    const joiningDate =
      body.joiningDate ||
      getToday();

    if (
      !employeeCode ||
      !name
    ) {
      fail(
        "Employee code and name are required."
      );
    }

    if (
      !isValidDate(joiningDate)
    ) {
      fail(
        "Invalid joining date."
      );
    }

    // Daily payment required

    const dailyWagePaise =
      toPaise(body.dailyWage);

    let faceTemplate = null;

    let faceRegistered = false;

    let faceConsentAt = null;

    // OPTIONAL FACE REGISTRATION

    if (body.descriptor != null) {
      if (
        body.consent !== true
      ) {
        fail(
          "Employee consent is required."
        );
      }

      const descriptor =
        validateDescriptor(
          body.descriptor
        );

      const existingFace =
        await findFaceMatch(
          descriptor
        );

      if (existingFace) {
        fail(
          "This face is already registered.",
          409
        );
      }

      faceTemplate =
        encryptFace(descriptor);

      faceRegistered = true;

      faceConsentAt = new Date();
    }

    const employee =
      await Employee.create({
        employeeCode,

        name,

        mobile:
          cleanText(body.mobile),

        designation:
          cleanText(body.designation),

        department:
          cleanText(body.department),

        joiningDate,

        wageRates: [
          {
            effectiveDate:
              joiningDate,

            dailyWagePaise,

            updatedAt: new Date(),

            updatedBy:
              req.user._id,
          },
        ],

        faceTemplate,

        faceRegistered,

        faceConsentAt,

        active: true,
      });

    res.status(201).json({
      success: true,

      message:
        "Employee registered successfully.",

      employee,
    });
  })
);

// =====================================================
// GET EMPLOYEES
// GET /api/attendance/employees
// =====================================================

router.get(
  "/employees",

  handle(async (req, res) => {
    const date = getToday();

    const employees =
      await Employee.find({
        active: true,
      })
        .select("-faceTemplate")
        .sort({
          employeeCode: 1,
        })
        .lean();

    const result =
      employees.map((employee) => {
        const dailyWagePaise =
          getDailyWage(
            employee,
            date
          );

        return {
          ...employee,

          dailyWage:
            dailyWagePaise === null
              ? null
              : dailyWagePaise / 100,
        };
      });

    res.json({
      success: true,

      employees: result,
    });
  })
);

// =====================================================
// UPDATE EMPLOYEE DAILY PAYMENT
// PUT /api/attendance/employees/:id/wage
// =====================================================

router.put(
  "/employees/:id/wage",

  handle(async (req, res) => {
    const employee =
      await getEmployee(
        req.params.id
      );

    const {
      dailyWage,

      effectiveDate,
    } = req.body || {};

    validateDate(effectiveDate);

    if (
      effectiveDate <
      employee.joiningDate
    ) {
      fail(
        "Payment date cannot be before joining date."
      );
    }

    const dailyWagePaise =
      toPaise(dailyWage);

    const rates = Array.from(
      employee.wageRates || []
    ).filter(
      (rate) =>
        rate.effectiveDate !==
        effectiveDate
    );

    rates.push({
      effectiveDate,

      dailyWagePaise,

      updatedAt: new Date(),

      updatedBy:
        req.user._id,
    });

    rates.sort((a, b) =>
      a.effectiveDate.localeCompare(
        b.effectiveDate
      )
    );

    const updatedEmployee =
      await Employee.findOneAndUpdate(
        {
          _id: employee._id,

          updatedAt:
            employee.updatedAt,
        },
        {
          $set: {
            wageRates: rates,
          },
        },
        {
          new: true,

          runValidators: true,
        }
      );

    if (!updatedEmployee) {
      fail(
        "Employee details changed. Refresh and try again.",
        409
      );
    }

    res.json({
      success: true,

      message:
        "Employee daily payment updated successfully.",

      employee:
        updatedEmployee,
    });
  })
);

// =====================================================
// REMOVE EMPLOYEE FACE DATA
// DELETE /api/attendance/employees/:id/face
// =====================================================

router.delete(
  "/employees/:id/face",

  handle(async (req, res) => {
    const employee =
      await getEmployee(
        req.params.id
      );

    await Employee.updateOne(
      {
        _id: employee._id,
      },
      {
        $set: {
          faceTemplate: null,

          faceRegistered: false,

          faceConsentAt: null,
        },
      }
    );

    res.json({
      success: true,

      message:
        "Employee face data removed successfully.",
    });
  })
);

// =====================================================
// ADD DAILY ADVANCE PAYMENT
// POST /api/attendance/advance-payment
// =====================================================

router.post(
  "/advance-payment",

  handle(async (req, res) => {
    const {
      employeeId,

      date,

      amount,

      remark,
    } = req.body || {};

    validateDate(date);

    const employee =
      await getEmployee(
        employeeId,
        date
      );

    const amountPaise =
      toPaise(amount);

    const attendance =
      await Attendance.findOneAndUpdate(
        {
          employeeId:
            employee._id,

          date,
        },
        {
          $push: {
            advancePayments: {
              amountPaise,

              remark:
                cleanText(remark),

              paidAt:
                new Date(),

              paidBy:
                req.user._id,
            },
          },

          $set: {
            updatedBy:
              req.user._id,
          },

          $setOnInsert: {
            markedBy:
              req.user._id,
          },
        },
        {
          new: true,

          upsert: true,

          runValidators: true,

          setDefaultsOnInsert: true,
        }
      );

    const result =
      calculateStatus(
        attendance,
        date
      );

    res.json({
      success: true,

      message:
        "Advance payment added successfully.",

      attendance,

      ...result,

      ...calculatePayment(
        employee,
        attendance,
        date,
        result
      ),
    });
  })
);

// =====================================================
// EDIT AN EXISTING ADVANCE PAYMENT
// PUT /api/attendance/advance-payment/:paymentId
// =====================================================

router.put(
  "/advance-payment/:paymentId",

  handle(async (req, res) => {
    const { paymentId } = req.params;
    const {
      employeeId,
      date,
      amount,
      remark,
      reason,
      expectedAmountPaise,
      expectedRemark,
    } = req.body || {};

    validateId(paymentId);
    validateDate(date);

    const employee = await getEmployee(employeeId, date);
    const amountPaise = toPaise(amount);
    const newRemark = cleanText(remark);
    const editReason = cleanText(reason);

    if (!editReason || editReason.length > 500) {
      fail("Enter an edit reason (maximum 500 characters).");
    }

    if (newRemark.length > 500) {
      fail("Payment remark must be 500 characters or less.");
    }

    const existing = await Attendance.findOne({
      employeeId: employee._id,
      date,
      "advancePayments._id": paymentId,
    });

    if (!existing) {
      fail("Advance payment not found.", 404);
    }

    const payment = existing.advancePayments.id(paymentId);

    if (!payment) {
      fail("Advance payment not found.", 404);
    }

    // Prevent a stale form from overwriting another admin's changes.
    if (
      !Number.isSafeInteger(expectedAmountPaise) ||
      typeof expectedRemark !== "string" ||
      expectedAmountPaise !== payment.amountPaise ||
      cleanText(expectedRemark) !== cleanText(payment.remark)
    ) {
      fail(
        "This advance payment has changed. Refresh records and try again.",
        409
      );
    }

    const paymentBefore = {
      _id: payment._id,
      amountPaise: payment.amountPaise,
      remark: payment.remark || "",
      paidAt: payment.paidAt,
      paidBy: payment.paidBy,
    };

    const paymentAfter = {
      ...paymentBefore,
      amountPaise,
      remark: newRemark,
    };

    const attendanceSnapshot = {
      punchIn: existing.punchIn,
      punchOut: existing.punchOut,
      manualStatus: existing.manualStatus,
      remark: existing.remark,
      punchInMethod: existing.punchInMethod,
      punchOutMethod: existing.punchOutMethod,
    };

    // Update only this transaction; preserve its original paidAt/paidBy.
    // Save the old and new amounts in the existing edit history.
    const attendance = await Attendance.findOneAndUpdate(
      {
        _id: existing._id,
        updatedAt: existing.updatedAt,
        "advancePayments._id": paymentId,
      },
      {
        $set: {
          "advancePayments.$.amountPaise": amountPaise,
          "advancePayments.$.remark": newRemark,
          updatedBy: req.user._id,
        },
        $push: {
          editHistory: {
            editedBy: req.user._id,
            editedAt: new Date(),
            reason: `Advance payment edited: ₹${(payment.amountPaise / 100).toFixed(2)} → ₹${(amountPaise / 100).toFixed(2)}. ${editReason}`,
            before: {
              ...attendanceSnapshot,
              advancePayment: paymentBefore,
            },
            after: {
              ...attendanceSnapshot,
              advancePayment: paymentAfter,
            },
          },
        },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!attendance) {
      fail(
        "Attendance was updated by another request. Refresh records and try again.",
        409
      );
    }

    const result = calculateStatus(attendance, date);

    res.json({
      success: true,
      message: `${employee.name} — Advance payment updated successfully.`,
      attendance,
      ...result,
      ...calculatePayment(employee, attendance, date, result),
    });
  })
);

// =====================================================
// AUTOMATIC FACE ATTENDANCE
// POST /api/attendance/auto-punch
// =====================================================

router.post(
  "/auto-punch",

  handle(async (req, res) => {
    const {
      descriptor,
    } = req.body || {};

    const matchedEmployee =
      await findFaceMatch(
        descriptor
      );

    if (!matchedEmployee) {
      fail(
        "Employee face not recognized.",
        404
      );
    }

    const date = getToday();

    const employee =
      await getEmployee(
        String(matchedEmployee._id),

        date
      );

    if (
      !employee.faceRegistered ||
      !employee.faceConsentAt
    ) {
      fail(
        "Employee face enrollment is inactive.",
        403
      );
    }

    const existing =
      await Attendance.findOne({
        employeeId:
          employee._id,

        date,
      });

    // ABSENT / LEAVE

    if (
      existing?.manualStatus
    ) {
      return res.json({
        success: true,

        recorded: false,

        message:
          `${employee.name} is marked ${existing.manualStatus}.`,
      });
    }

    // ALREADY COMPLETED ATTENDANCE

    if (
      existing?.punchOut
    ) {
      return res.json({
        success: true,

        recorded: false,

        message:
          `${employee.name} — Today's attendance is already complete.`,
      });
    }

    // FIRST SCAN - PUNCH IN

    if (
      !existing?.punchIn
    ) {
      const result =
        await createPunch(
          employee,

          "in",

          "Face",

          req.user._id
        );

      return res.json({
        success: true,

        recorded: true,

        action: "in",

        message:
          `${employee.name} — Punch In Successful!`,

        ...result,
      });
    }

    // DUPLICATE SCAN PROTECTION

    const elapsedMinutes =
      (
        Date.now() -
        new Date(
          existing.punchIn
        ).getTime()
      ) / 60000;

    if (
      elapsedMinutes <
      PUNCH_COOLDOWN_MINUTES
    ) {
      return res.json({
        success: true,

        recorded: false,

        message:
          `${employee.name} — Punch In already recorded.`,
      });
    }

    // SECOND ELIGIBLE SCAN - PUNCH OUT

    const result =
      await createPunch(
        employee,

        "out",

        "Face",

        req.user._id,

        PUNCH_COOLDOWN_MINUTES
      );

    res.json({
      success: true,

      recorded: true,

      action: "out",

      message:
        `${employee.name} — Punch Out Successful!`,

      ...result,
    });
  })
);

// =====================================================
// LEGACY FACE PUNCH API
// =====================================================

router.post(
  "/face-punch",

  handle(async (req, res) => {
    const {
      descriptor,

      action,
    } = req.body || {};

    if (
      !["in", "out"].includes(action)
    ) {
      fail(
        "Invalid punch action."
      );
    }

    const matchedEmployee =
      await findFaceMatch(
        descriptor
      );

    if (!matchedEmployee) {
      fail(
        "Employee face not recognized.",
        404
      );
    }

    const employee =
      await getEmployee(
        String(matchedEmployee._id),

        getToday()
      );

    if (
      !employee.faceRegistered ||
      !employee.faceConsentAt
    ) {
      fail(
        "Face enrollment is inactive.",
        403
      );
    }

    const result =
      await createPunch(
        employee,

        action,

        "Face",

        req.user._id,

        action === "out"
          ? PUNCH_COOLDOWN_MINUTES
          : 0
      );

    res.json({
      success: true,

      message:
        action === "in"
          ? "Punch In Successful."
          : "Punch Out Successful.",

      ...result,
    });
  })
);

// =====================================================
// ADMIN MANUAL PUNCH API
// =====================================================

router.post(
  "/manual-punch",

  handle(async (req, res) => {
    const {
      employeeId,

      action,
    } = req.body || {};

    if (
      !["in", "out"].includes(action)
    ) {
      fail(
        "Invalid punch action."
      );
    }

    const employee =
      await getEmployee(
        employeeId,

        getToday()
      );

    const result =
      await createPunch(
        employee,

        action,

        "Manual",

        req.user._id
      );

    res.json({
      success: true,

      message:
        action === "in"
          ? "Manual Punch In Successful."
          : "Manual Punch Out Successful.",

      ...result,
    });
  })
);

// =====================================================
// MARK ABSENT / LEAVE
// =====================================================

router.post(
  "/mark-status",

  handle(async (req, res) => {
    const {
      employeeId,

      date,

      status,

      remark,
    } = req.body || {};

    validateDate(date);

    const employee =
      await getEmployee(
        employeeId,

        date
      );

    if (
      ![
        "Absent",
        "Leave",
      ].includes(status)
    ) {
      fail(
        "Invalid attendance status."
      );
    }

    const reason =
      cleanText(remark);

    if (
      status === "Leave" &&
      !reason
    ) {
      fail(
        "Leave reason is required."
      );
    }

    const existing =
      await Attendance.findOne({
        employeeId,

        date,
      });

    if (
      existing?.punchIn ||
      existing?.punchOut
    ) {
      fail(
        "Attendance already recorded. Use the Edit option.",
        409
      );
    }

    let attendance;

    if (existing) {
      attendance =
        await Attendance.findOneAndUpdate(
          {
            _id: existing._id,

            updatedAt: existing.updatedAt,

            punchIn: null,

            punchOut: null,
          },
          {
            $set: {
              manualStatus: status,

              remark: reason,

              updatedBy: req.user._id,
            },

            $push: {
              editHistory: {
                editedBy: req.user._id,

                editedAt: new Date(),

                reason:
                  reason || "Status updated",

                before: {
                  manualStatus:
                    existing.manualStatus,

                  remark: existing.remark,
                },

                after: {
                  manualStatus: status,

                  remark: reason,
                },
              },
            },
          },
          {
            new: true,

            runValidators: true,
          }
        );

      if (!attendance) {
        fail(
          "Attendance changed. Refresh and try again.",
          409
        );
      }
    } else {
      attendance =
        await Attendance.create({
          employeeId,

          date,

          manualStatus: status,

          remark: reason,

          markedBy: req.user._id,

          updatedBy: req.user._id,
        });
    }

    const result =
      calculateStatus(
        attendance,
        date
      );

    res.json({
      success: true,

      message:
        `${employee.name} marked as ${status}.`,

      attendance,

      ...result,

      ...calculatePayment(
        employee,
        attendance,
        date,
        result
      ),
    });
  })
);

// =====================================================
// CLEAR ABSENT / LEAVE
// =====================================================

router.post(
  "/clear-status",

  handle(async (req, res) => {
    const {
      employeeId,

      date,
    } = req.body || {};

    validateDate(date);

    await getEmployee(
      employeeId,

      date
    );

    const existing =
      await Attendance.findOne({
        employeeId,

        date,

        punchIn: null,

        punchOut: null,

        manualStatus: {
          $in: [
            "Absent",
            "Leave",
          ],
        },
      });

    if (!existing) {
      fail(
        "No Absent or Leave record found.",
        404
      );
    }

    // Keep advance payments and previous history

    const updated =
      await Attendance.findOneAndUpdate(
        {
          _id: existing._id,

          updatedAt:
            existing.updatedAt,

          punchIn: null,

          punchOut: null,
        },
        {
          $set: {
            manualStatus: null,

            remark: "",

            updatedBy:
              req.user._id,
          },

          $push: {
            editHistory: {
              editedBy:
                req.user._id,

              editedAt:
                new Date(),

              reason:
                "Manual status cleared.",

              before: {
                manualStatus:
                  existing.manualStatus,

                remark:
                  existing.remark,
              },

              after: {
                manualStatus: null,

                remark: "",
              },
            },
          },
        },
        {
          new: true,

          runValidators: true,
        }
      );

    if (!updated) {
      fail(
        "Attendance changed. Refresh and try again.",
        409
      );
    }

    res.json({
      success: true,

      message:
        "Attendance status cleared successfully.",
    });
  })
);

// =====================================================
// PARSE ATTENDANCE TIME
// =====================================================

const parseAttendanceTime = (
  date,

  time
) => {
  if (
    time === null ||
    time === undefined ||
    time === ""
  ) {
    return null;
  }

  if (
    typeof time !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(
      time
    )
  ) {
    fail(
      "Invalid time. Use HH:mm format."
    );
  }

  const value =
    new Date(
      `${date}T${time}:00+05:30`
    );

  if (
    Number.isNaN(value.getTime())
  ) {
    fail(
      "Invalid attendance time."
    );
  }

  return value;
};

// =====================================================
// EDIT DAILY ATTENDANCE
// PUT /api/attendance/records/:employeeId/:date
// =====================================================

router.put(
  "/records/:employeeId/:date",

  handle(async (req, res) => {
    const {
      employeeId,

      date,
    } = req.params;

    const body =
      req.body || {};

    validateDate(date);

    const employee =
      await getEmployee(
        employeeId,

        date
      );

    const remark =
      cleanText(body.remark);

    if (!remark) {
      fail(
        "Reason for editing attendance is required."
      );
    }

    const manualStatus =
      body.manualStatus || null;

    if (
      ![
        null,

        "Absent",

        "Leave",
      ].includes(manualStatus)
    ) {
      fail(
        "Invalid attendance status."
      );
    }

    const existing =
      await Attendance.findOne({
        employeeId,

        date,
      });

    let punchIn = null;

    let punchOut = null;

    if (!manualStatus) {
      punchIn =
        parseAttendanceTime(
          date,

          body.punchIn
        );

      punchOut =
        parseAttendanceTime(
          date,

          body.punchOut
        );

      // Preserve original seconds when minute is unchanged

      const sameMinute = (first, second) =>
        first != null &&
        second != null &&
        Math.floor(
          new Date(first).getTime() / 60000
        ) ===
        Math.floor(
          new Date(second).getTime() / 60000
        );

      if (
        sameMinute(
          existing?.punchIn,
          punchIn
        )
      ) {
        punchIn =
          existing.punchIn;
      }

      if (
        sameMinute(
          existing?.punchOut,
          punchOut
        )
      ) {
        punchOut =
          existing.punchOut;
      }
    }

    if (
      punchOut &&
      !punchIn
    ) {
      fail(
        "Punch In is required before Punch Out."
      );
    }

    if (
      punchIn &&
      punchOut &&
      punchOut <= punchIn
    ) {
      fail(
        "Punch Out must be after Punch In."
      );
    }

    const now =
      new Date();

    if (
      (
        punchIn &&
        punchIn > now
      ) ||
      (
        punchOut &&
        punchOut > now
      )
    ) {
      fail(
        "Future punch timing is not allowed."
      );
    }

    const before = existing
      ? {
          punchIn:
            existing.punchIn,

          punchOut:
            existing.punchOut,

          manualStatus:
            existing.manualStatus,

          remark:
            existing.remark,

          punchInMethod:
            existing.punchInMethod,

          punchOutMethod:
            existing.punchOutMethod,
        }
      : null;

    const sameTime = (first, second) =>
      first != null &&
      second != null &&
      new Date(first).getTime() ===
        new Date(second).getTime();

    const after = {
      punchIn,

      punchOut,

      manualStatus,

      remark,

      punchInMethod: punchIn
        ? sameTime(
            existing?.punchIn,
            punchIn
          )
          ? existing.punchInMethod ||
            "Manual"
          : "Manual"
        : null,

      punchOutMethod: punchOut
        ? sameTime(
            existing?.punchOut,
            punchOut
          )
          ? existing.punchOutMethod ||
            "Manual"
          : "Manual"
        : null,
    };

    const history = {
      editedBy:
        req.user._id,

      editedAt:
        now,

      reason:
        remark,

      before,

      after,
    };

    let attendance;

    if (existing) {
      attendance =
        await Attendance.findOneAndUpdate(
          {
            _id: existing._id,

            updatedAt:
              existing.updatedAt,
          },
          {
            $set: {
              ...after,

              updatedBy:
                req.user._id,
            },

            $push: {
              editHistory:
                history,
            },
          },
          {
            new: true,

            runValidators: true,
          }
        );

      if (!attendance) {
        fail(
          "Attendance was updated by another request. Refresh and try again.",
          409
        );
      }
    } else {
      attendance =
        await Attendance.create({
          employeeId,

          date,

          ...after,

          markedBy:
            req.user._id,

          updatedBy:
            req.user._id,

          editHistory: [
            history,
          ],
        });
    }

    const result =
      calculateStatus(
        attendance,

        date
      );

    res.json({
      success: true,

      message:
        `${employee.name}'s attendance updated successfully.`,

      attendance,

      ...result,

      ...calculatePayment(
        employee,

        attendance,

        date,

        result
      ),
    });
  })
);

// =====================================================
// GET DAILY ATTENDANCE AND PAYMENT REPORT
// GET /api/attendance/records?date=YYYY-MM-DD
// =====================================================

router.get(
  "/records",

  handle(async (req, res) => {
    const date =
      req.query.date ||
      getToday();

    validateDate(date);

    const employees =
      await Employee.find({
        active: true,

        joiningDate: {
          $lte: date,
        },
      })
        .select("-faceTemplate")
        .sort({
          employeeCode: 1,
        })
        .lean();

    const attendanceRecords =
      await Attendance.find({
        date,
      }).lean();

    const attendanceMap =
      new Map(
        attendanceRecords.map(
          (record) => [
            String(
              record.employeeId
            ),

            record,
          ]
        )
      );

    const records =
      employees.map((employee) => {
        const attendance =
          attendanceMap.get(
            String(employee._id)
          );

        const result =
          calculateStatus(
            attendance,

            date
          );

        const payment =
          calculatePayment(
            employee,

            attendance,

            date,

            result
          );

        return {
          employeeId:
            employee._id,

          employeeCode:
            employee.employeeCode,

          name:
            employee.name,

          mobile:
            employee.mobile,

          department:
            employee.department,

          designation:
            employee.designation,

          date,

          punchIn:
            attendance?.punchIn ||
            null,

          punchOut:
            attendance?.punchOut ||
            null,

          manualStatus:
            attendance?.manualStatus ||
            null,

          punchInMethod:
            attendance?.punchInMethod ||
            null,

          punchOutMethod:
            attendance?.punchOutMethod ||
            null,

          remark:
            attendance?.remark ||
            "",

          ...result,

          ...payment,
        };
      });

    // DAILY TOTALS

    const totals =
      records.reduce(
        (total, record) => {
          total.totalEmployees++;

          total.workingMinutes +=
            record.workingMinutes;

          total.earnedPaise +=
            record.earnedPaise;

          total.advancePaise +=
            record.advancePaise;

          total.balancePaise +=
            record.balancePaise;

          return total;
        },
        {
          totalEmployees: 0,

          workingMinutes: 0,

          earnedPaise: 0,

          advancePaise: 0,

          balancePaise: 0,
        }
      );

    totals.totalEarned =
      totals.earnedPaise / 100;

    totals.totalAdvance =
      totals.advancePaise / 100;

    totals.totalBalance =
      totals.balancePaise / 100;

    res.json({
      success: true,

      date,

      shift: {
        start: "10:00 AM",

        end: "06:00 PM",

        totalMinutes:
          FULL_DAY_MINUTES,
      },

      totals,

      records,
    });
  })
);

// =====================================================
// GET ATTENDANCE EDIT HISTORY
// =====================================================

router.get(
  "/records/:employeeId/:date/history",

  handle(async (req, res) => {
    const {
      employeeId,

      date,
    } = req.params;

    validateId(employeeId);

    validateDate(date);

    const record =
      await Attendance.findOne({
        employeeId,

        date,
      })
        .select("editHistory")
        .populate(
          "editHistory.editedBy",

          "name email"
        )
        .lean();

    res.json({
      success: true,

      history:
        record?.editHistory ||
        [],
    });
  })
);

// =====================================================
// MONTHLY ATTENDANCE AND PAYMENT REPORT
// GET /api/attendance/monthly-report
// =====================================================

router.get(
  "/monthly-report",

  handle(async (req, res) => {
    const today =
      getToday();

    const month =
      req.query.month ||
      today.slice(0, 7);

    if (
      typeof month !== "string" ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(
        month
      )
    ) {
      fail(
        "Invalid month. Use YYYY-MM."
      );
    }

    if (
      month >
      today.slice(0, 7)
    ) {
      fail(
        "Future monthly report is not allowed."
      );
    }

    const startDate =
      `${month}-01`;

    if (
      !isValidDate(startDate)
    ) {
      fail(
        "Invalid report month."
      );
    }

    const monthEnd =
      new Date(
        `${startDate}T00:00:00.000Z`
      );

    monthEnd.setUTCMonth(
      monthEnd.getUTCMonth() + 1
    );

    monthEnd.setUTCDate(0);

    const lastDate =
      monthEnd
        .toISOString()
        .slice(0, 10);

    const endDate =
      lastDate > today
        ? today
        : lastDate;

    // GET EMPLOYEES

    const employees =
      await Employee.find({
        active: true,

        joiningDate: {
          $lte: endDate,
        },
      })
        .select("-faceTemplate")
        .sort({
          employeeCode: 1,
        })
        .lean();

    // GET MONTHLY ATTENDANCE

    const attendanceRecords =
      await Attendance.find({
        date: {
          $gte: startDate,

          $lte: endDate,
        },
      }).lean();

    const attendanceMap =
      new Map(
        attendanceRecords.map(
          (record) => [
            `${record.employeeId}_${record.date}`,

            record,
          ]
        )
      );

    // GENERATE EMPLOYEE REPORTS

    const reports =
      employees.map((employee) => {
        const report = {
          employeeId:
            employee._id,

          employeeCode:
            employee.employeeCode,

          name:
            employee.name,

          mobile:
            employee.mobile,

          department:
            employee.department,

          designation:
            employee.designation,

          totalDays: 0,

          present: 0,

          halfDay: 0,

          absent: 0,

          leave: 0,

          review: 0,

          pending: 0,

          totalAttendanceDays: 0,

          workingMinutes: 0,

          earnedPaise: 0,

          advancePaise: 0,

          balancePaise: 0,

          paymentReviewDays: 0,

          days: [],
        };

        const employeeStart =
          employee.joiningDate >
          startDate
            ? employee.joiningDate
            : startDate;

        // DATE WISE CALCULATION

        for (
          let date = employeeStart;

          date <= endDate;

          date = addDays(date, 1)
        ) {
          const attendance =
            attendanceMap.get(
              `${employee._id}_${date}`
            );

          const result =
            calculateStatus(
              attendance,

              date
            );

          const payment =
            calculatePayment(
              employee,

              attendance,

              date,

              result
            );

          report.totalDays++;

          report.workingMinutes +=
            result.workingMinutes;

          report.totalAttendanceDays +=
            result.attendanceDays;

          report.earnedPaise +=
            payment.earnedPaise;

          report.advancePaise +=
            payment.advancePaise;

          report.balancePaise +=
            payment.balancePaise;

          if (
            payment.paymentPending
          ) {
            report.paymentReviewDays++;
          }

          // ATTENDANCE COUNTS

          switch (result.status) {
            case "Present":
              report.present++;
              break;

            case "Half Day":
              report.halfDay++;
              break;

            case "Absent":
              report.absent++;
              break;

            case "Leave":
              report.leave++;
              break;

            case "Short Hours":

            case "Missing Punch Out":
              report.review++;
              break;

            default:
              report.pending++;
              break;
          }

          // DAILY REPORT DETAILS

          report.days.push({
            date,

            punchIn:
              attendance?.punchIn ||
              null,

            punchOut:
              attendance?.punchOut ||
              null,

            manualStatus:
              attendance?.manualStatus ||
              null,

            remark:
              attendance?.remark ||
              "",

            ...result,

            ...payment,
          });
        }

        // MONTHLY WORKING HOURS

        report.totalWorkingHours =
          Number(
            (
              report.workingMinutes /
              60
            ).toFixed(2)
          );

        // MONTHLY PAYMENT TOTALS

        report.totalEarned =
          report.earnedPaise / 100;

        report.totalAdvance =
          report.advancePaise / 100;

        report.totalBalance =
          report.balancePaise / 100;

        const dailyWagePaise =
          getDailyWage(
            employee,
            endDate
          );

        report.dailyWage =
          dailyWagePaise === null
            ? null
            : dailyWagePaise / 100;

        return report;
      });

    // =================================================
    // ALL EMPLOYEES TOTAL
    // =================================================

    const totals =
      reports.reduce(
        (result, report) => {
          result.totalEmployees++;

          result.totalDays +=
            report.totalDays;

          result.present +=
            report.present;

          result.halfDay +=
            report.halfDay;

          result.absent +=
            report.absent;

          result.leave +=
            report.leave;

          result.review +=
            report.review;

          result.pending +=
            report.pending;

          result.totalAttendanceDays +=
            report.totalAttendanceDays;

          result.workingMinutes +=
            report.workingMinutes;

          result.earnedPaise +=
            report.earnedPaise;

          result.advancePaise +=
            report.advancePaise;

          result.balancePaise +=
            report.balancePaise;

          result.paymentReviewDays +=
            report.paymentReviewDays;

          return result;
        },
        {
          totalEmployees: 0,

          totalDays: 0,

          present: 0,

          halfDay: 0,

          absent: 0,

          leave: 0,

          review: 0,

          pending: 0,

          totalAttendanceDays: 0,

          workingMinutes: 0,

          earnedPaise: 0,

          advancePaise: 0,

          balancePaise: 0,

          paymentReviewDays: 0,
        }
      );

    totals.totalWorkingHours =
      Number(
        (
          totals.workingMinutes /
          60
        ).toFixed(2)
      );

    totals.totalEarned =
      totals.earnedPaise / 100;

    totals.totalAdvance =
      totals.advancePaise / 100;

    totals.totalBalance =
      totals.balancePaise / 100;

    // FINAL MONTHLY RESPONSE

    res.json({
      success: true,

      month,

      startDate,

      endDate,

      shift: {
        start: "10:00 AM",

        end: "06:00 PM",

        fullDayMinutes:
          FULL_DAY_MINUTES,

        halfDayMinutes:
          HALF_DAY_MINUTES,
      },

      totals,

      reports,
    });
  })
);

// =====================================================
// EXPORT ROUTER
// =====================================================

module.exports = router;