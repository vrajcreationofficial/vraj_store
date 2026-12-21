const { Attendance } = require("../models/Attendance");

// =====================================================
// CONFIGURATION
// =====================================================

const TIME_ZONE = "Asia/Kolkata";
const SHIFT_END = "18:00:00";
const CHECK_INTERVAL = 60 * 1000;

let schedulerTimer = null;
let isRunning = false;

// =====================================================
// GET TODAY DATE (INDIA)
// =====================================================

const getToday = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

// =====================================================
// GET SHIFT END TIME
// =====================================================

const getShiftEnd = (date) => {
  return new Date(`${date}T${SHIFT_END}+05:30`);
};

// =====================================================
// AUTOMATIC PUNCH OUT
// =====================================================

const autoPunchOut = async () => {
  if (isRunning) return;

  isRunning = true;

  try {
    const now = new Date();
    const today = getToday();

    const records = await Attendance.find({
      date: { $lte: today },

      punchIn: {
        $exists: true,
        $ne: null,
      },

      punchOut: null,

      manualStatus: {
        $nin: ["Absent", "Leave"],
      },
    })
      .select("_id date punchIn")
      .lean();

    if (!records.length) return;

    const operations = [];

    for (const record of records) {
      const shiftEnd = getShiftEnd(record.date);

      if (Number.isNaN(shiftEnd.getTime())) {
        continue;
      }

      // Shift is not completed yet
      if (now < shiftEnd) {
        continue;
      }

      // Prevent invalid punch-out time
      if (new Date(record.punchIn) >= shiftEnd) {
        continue;
      }

      operations.push({
        updateOne: {
          filter: {
            _id: record._id,

            punchIn: record.punchIn,

            punchOut: null,

            manualStatus: {
              $nin: ["Absent", "Leave"],
            },
          },

          update: {
            $set: {
              punchOut: shiftEnd,
              punchOutMethod: "Auto",
            },
          },
        },
      });
    }

    if (!operations.length) return;

    const result = await Attendance.bulkWrite(
      operations,
      {
        ordered: false,
      }
    );

    console.log(
      `[ATTENDANCE] Automatic Punch Out: ${result.modifiedCount} employee(s)`
    );
  } catch (error) {
    console.error(
      "[ATTENDANCE] Auto Punch Out Error:",
      error.message
    );
  } finally {
    isRunning = false;
  }
};

// =====================================================
// START SCHEDULER
// =====================================================

const startAttendanceScheduler = () => {
  if (schedulerTimer) return;

  console.log(
    "[ATTENDANCE] Automatic Punch Out Scheduler Started"
  );

  console.log(
    "[ATTENDANCE] Shift End: 06:00 PM IST"
  );

  // Recover missed punch-outs on server startup
  void autoPunchOut();

  // Check every minute
  schedulerTimer = setInterval(() => {
    void autoPunchOut();
  }, CHECK_INTERVAL);
};

// =====================================================
// STOP SCHEDULER
// =====================================================

const stopAttendanceScheduler = () => {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
};

// =====================================================
// EXPORT
// =====================================================

module.exports = {
  autoPunchOut,
  startAttendanceScheduler,
  stopAttendanceScheduler,
};