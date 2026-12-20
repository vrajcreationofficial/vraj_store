import React, {
  useState,
} from "react";

import api from "../services/api";

// =====================================================
// CONVERT TIME TO IST INPUT FORMAT
// =====================================================

const toInputTime = (value) => {
  if (!value) {
    return "";
  }

  return new Date(
    value
  ).toLocaleTimeString(
    "en-GB",
    {
      timeZone: "Asia/Kolkata",

      hour: "2-digit",

      minute: "2-digit",

      hourCycle: "h23",
    }
  );
};

// =====================================================
// EDIT ATTENDANCE MODAL
// =====================================================

export default function AttendanceEdit({
  record,

  onClose,

  onSaved,
}) {
  const [form, setForm] =
    useState({
      punchIn:
        toInputTime(
          record.punchIn
        ),

      punchOut:
        toInputTime(
          record.punchOut
        ),

      manualStatus:
        record.manualStatus || "",

      remark: "",
    });

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const inputStyle =
    "w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none focus:border-amber-500";

  const handleChange = (
    field,
    value
  ) => {
    setForm((prev) => ({
      ...prev,

      [field]: value,
    }));
  };

  // ===================================================
  // SAVE ATTENDANCE
  // ===================================================

  const handleSave = async (
    e
  ) => {
    e.preventDefault();

    try {
      setLoading(true);

      setError("");

      if (!form.remark.trim()) {
        throw new Error(
          "Please enter edit reason."
        );
      }

      const response =
        await api.put(
          `/attendance/records/${record.employeeId}/${record.date}`,

          form
        );

      await onSaved(
        response.data.message
      );
    } catch (err) {
      setError(
        err.response?.data?.message ||
        err.message ||
        "Unable to update attendance."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[999] flex items-center justify-center overflow-y-auto bg-black/50 p-4">

      <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-slate-800 shadow-2xl">

        <div className="mb-5 flex items-center justify-between">

          <div>

            <h2 className="text-xl font-black">
              Edit Daily Attendance
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              {record.name} — {record.date}
            </p>

          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-lg bg-slate-100 px-3 py-2"
          >
            ✕
          </button>

        </div>

        <form
          onSubmit={handleSave}
          className="space-y-4"
        >

          <div>

            <label className="mb-1 block text-sm font-bold">
              Attendance Status
            </label>

            <select
              value={
                form.manualStatus
              }
              onChange={(e) =>
                handleChange(
                  "manualStatus",
                  e.target.value
                )
              }
              className={inputStyle}
            >

              <option value="">
                Calculate from Punch Timing
              </option>

              <option value="Absent">
                Absent
              </option>

              <option value="Leave">
                Leave
              </option>

            </select>

          </div>

          {!form.manualStatus ? (
            <div className="grid grid-cols-2 gap-4">

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Punch In Time
                </label>

                <input
                  type="time"
                  value={form.punchIn}
                  onChange={(e) =>
                    handleChange(
                      "punchIn",
                      e.target.value
                    )
                  }
                  className={inputStyle}
                />

              </div>

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Punch Out Time
                </label>

                <input
                  type="time"
                  value={form.punchOut}
                  onChange={(e) =>
                    handleChange(
                      "punchOut",
                      e.target.value
                    )
                  }
                  className={inputStyle}
                />

              </div>

            </div>
          ) : (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
              Selecting Absent or Leave will clear
              the punch timings. Previous values
              will remain in edit history.
            </p>
          )}

          <div>

            <label className="mb-1 block text-sm font-bold">
              Edit Reason *
            </label>

            <textarea
              rows={3}
              required
              value={form.remark}
              onChange={(e) =>
                handleChange(
                  "remark",
                  e.target.value
                )
              }
              placeholder="Reason for attendance correction"
              className={inputStyle}
            />

          </div>

          {error && (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex gap-3">

            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 rounded-xl bg-slate-100 p-3 font-bold"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-xl bg-amber-600 p-3 font-bold text-white disabled:opacity-50"
            >
              {loading
                ? "Saving..."
                : "Update Attendance"}
            </button>

          </div>

        </form>

      </div>

    </div>
  );
}