import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import { jsPDF } from "jspdf";

import { autoTable } from "jspdf-autotable";

import api from "../services/api";

// =====================================================
// CURRENT INDIAN MONTH
// =====================================================

const getCurrentMonth = () => {
  const parts =
    new Intl.DateTimeFormat(
      "en-GB",

      {
        timeZone:
          "Asia/Kolkata",

        year: "numeric",

        month: "2-digit",
      }
    ).formatToParts(
      new Date()
    );

  const values =
    Object.fromEntries(
      parts.map(
        ({ type, value }) => [
          type,
          value,
        ]
      )
    );

  return `${values.year}-${values.month}`;
};

// =====================================================
// FORMAT TIME
// =====================================================

const formatTime = (
  value
) => {
  if (!value) {
    return "-";
  }

  return new Date(
    value
  ).toLocaleTimeString(
    "en-IN",
    {
      timeZone:
        "Asia/Kolkata",

      hour: "2-digit",

      minute: "2-digit",

      hour12: true,
    }
  );
};

// =====================================================
// FORMAT WORKING HOURS
// =====================================================

const formatHours = (
  minutes
) => {
  return `${Math.floor(
    minutes / 60
  )}h ${minutes % 60}m`;
};

// =====================================================
// MONTHLY ATTENDANCE COMPONENT
// =====================================================

export default function MonthlyAttendance() {
  const [month, setMonth] =
    useState(
      getCurrentMonth
    );

  const [reports, setReports] =
    useState([]);

  const [endDate, setEndDate] =
    useState("");

  const [search, setSearch] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const [error, setError] =
    useState("");

  // ===================================================
  // LOAD MONTHLY REPORT
  // ===================================================

  useEffect(() => {
    let active = true;

    setReports([]);

    setEndDate("");

    setLoading(true);

    setError("");

    setMessage("");

    api.get(
      "/attendance/monthly-report",

      {
        params: {
          month,
        },
      }
    )
      .then(({ data }) => {
        if (!active) {
          return;
        }

        setReports(
          data.reports || []
        );

        setEndDate(
          data.endDate || ""
        );
      })
      .catch((err) => {
        if (active) {
          setError(
            err.response?.data?.message ||
            "Unable to load monthly report."
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [month]);

  // ===================================================
  // FILTER EMPLOYEES
  // ===================================================

  const filteredReports =
    useMemo(
      () =>
        reports.filter(
          (employee) =>
            employee.name
              .toLowerCase()
              .includes(
                search.toLowerCase()
              ) ||
            employee.employeeCode
              .toLowerCase()
              .includes(
                search.toLowerCase()
              )
        ),
      [
        reports,
        search,
      ]
    );

  // ===================================================
  // MONTHLY TOTALS
  // ===================================================

  const totals = useMemo(() => {
    return reports.reduce(
      (sum, report) => ({
        present:
          sum.present +
          report.present,

        halfDay:
          sum.halfDay +
          report.halfDay,

        absent:
          sum.absent +
          report.absent,

        leave:
          sum.leave +
          report.leave,

        workingMinutes:
          sum.workingMinutes +
          report.workingMinutes,
      }),
      {
        present: 0,

        halfDay: 0,

        absent: 0,

        leave: 0,

        workingMinutes: 0,
      }
    );
  }, [reports]);

  // ===================================================
  // COMMON PDF HEADER
  // ===================================================

  const addPDFHeader = (
    doc,
    title
  ) => {
    doc.setFillColor(
      30,
      41,
      59
    );

    doc.rect(
      0,
      0,
      210,
      30,
      "F"
    );

    doc.setTextColor(
      255,
      255,
      255
    );

    doc.setFontSize(20);

    doc.setFont(
      "helvetica",
      "bold"
    );

    doc.text(
      "VRAJ CREATION",

      105,

      12,

      {
        align: "center",
      }
    );

    doc.setFontSize(11);

    doc.text(
      title,

      105,

      22,

      {
        align: "center",
      }
    );

    doc.setTextColor(
      30,
      41,
      59
    );

    doc.setFontSize(10);
  };

  // ===================================================
  // EMPLOYEE MONTHLY PDF
  // ===================================================

  const generateEmployeePDF = (
    employee
  ) => {
    const doc = new jsPDF();

    addPDFHeader(
      doc,

      "MONTHLY EMPLOYEE ATTENDANCE REPORT"
    );

    doc.text(
      `Employee: ${employee.name}`,
      15,
      40
    );

    doc.text(
      `Employee Code: ${employee.employeeCode}`,
      15,
      47
    );

    doc.text(
      `Department: ${employee.department || "-"}`,
      15,
      54
    );

    doc.text(
      `Reporting Period: ${month}-01 to ${endDate}`,
      15,
      61
    );

    doc.text(
      "Shift: 08:00 AM - 06:00 PM",
      15,
      68
    );

    // ===============================================
    // ATTENDANCE SUMMARY TABLE
    // ===============================================

    autoTable(doc, {
      startY: 75,

      head: [
        [
          "Present",
          "Half Day",
          "Absent",
          "Leave",
          "Review",
          "Pending",
        ],
      ],

      body: [
        [
          employee.present,

          employee.halfDay,

          employee.absent,

          employee.leave,

          employee.review,

          employee.pending,
        ],
      ],

      headStyles: {
        fillColor: [
          30,
          41,
          59,
        ],
      },

      styles: {
        fontSize: 9,

        halign: "center",
      },
    });

    let y =
      doc.lastAutoTable.finalY +
      10;

    doc.setFont(
      "helvetica",

      "bold"
    );

    doc.text(
      `Total Working Hours: ${formatHours(
        employee.workingMinutes
      )}`,
      15,
      y
    );

    doc.text(
      `Attendance Days: ${employee.totalAttendanceDays}`,
      15,
      y + 7
    );

    doc.setFont(
      "helvetica",

      "normal"
    );

    // ===============================================
    // DAILY ATTENDANCE TABLE
    // ===============================================

    autoTable(doc, {
      startY: y + 15,

      head: [
        [
          "Date",
          "Punch In",
          "Punch Out",
          "Hours",
          "Status",
          "Remark",
        ],
      ],

      body: employee.days.map(
        (day) => [
          day.date,

          formatTime(
            day.punchIn
          ),

          formatTime(
            day.punchOut
          ),

          day.punchIn &&
          day.punchOut
            ? formatHours(
                day.workingMinutes
              )
            : "-",

          day.status,

          day.remark || "-",
        ]
      ),

      styles: {
        fontSize: 8,

        cellPadding: 2,
      },

      headStyles: {
        fillColor: [
          217,
          119,
          6,
        ],
      },

      margin: {
        bottom: 20,
      },
    });

    let lastY =
      doc.lastAutoTable.finalY + 15;

    if (
      lastY + 35 >
      doc.internal.pageSize.getHeight()
    ) {
      doc.addPage();

      lastY = 20;
    }

    doc.setFontSize(9);

    doc.text(
      "Present = 1 day; Half Day = 0.5 day.",
      15,
      lastY
    );

    doc.text(
      "Leave and pending/review records are counted separately.",
      15,
      lastY + 5
    );

    doc.text(
      "Working hours are recorded within the scheduled shift.",
      15,
      lastY + 10
    );

   
    const safeCode =
      employee.employeeCode
        .replace(
          /[^a-zA-Z0-9_-]/g,
          "_"
        );

    return {
      doc,

      fileName:
        `${safeCode}-Attendance-${month}.pdf`,
    };
  };

  // ===================================================
  // DOWNLOAD EMPLOYEE PDF
  // ===================================================

  const downloadPDF = (
    employee
  ) => {
    const {
      doc,
      fileName,
    } = generateEmployeePDF(
      employee
    );

    doc.save(fileName);

    setMessage(
      "Attendance PDF generated successfully."
    );
  };

  // ===================================================
  // WHATSAPP PDF SHARE
  // ===================================================

  const shareWhatsApp = async (
    employee
  ) => {
    try {
      setError("");

      const {
        doc,
        fileName,
      } = generateEmployeePDF(
        employee
      );

      const file = new File(
        [
          doc.output("blob"),
        ],

        fileName,

        {
          type:
            "application/pdf",
        }
      );

      // ===============================================
      // SHARE DIRECT PDF WHEN DEVICE SUPPORTS IT
      // ===============================================

      if (
        navigator.share &&
        navigator.canShare?.({
          files: [file],
        })
      ) {
        await navigator.share({
          title:
            "Vraj Creation Attendance",

          files: [file],
        });

        setMessage(
          "PDF passed to device sharing."
        );

        return;
      }

      // ===============================================
      // DESKTOP FALLBACK
      // ===============================================

      doc.save(fileName);

      const text =
        `Vraj Creation - Monthly Attendance Report (${month}). Please find the attached PDF.`;

      window.open(
        `https://wa.me/?text=${encodeURIComponent(text)}`,

        "_blank",

        "noopener,noreferrer"
      );

      setMessage(
        "PDF downloaded. Select WhatsApp contact and attach the downloaded PDF."
      );
    } catch (err) {
      if (
        err.name === "AbortError"
      ) {
        return;
      }

      setError(
        "Direct sharing unavailable. Download PDF and attach it manually on WhatsApp."
      );
    }
  };

  // ===================================================
  // ALL EMPLOYEES MONTHLY PDF
  // ===================================================

  const downloadAllPDF = () => {
    const doc = new jsPDF();

    addPDFHeader(
      doc,

      "MONTHLY ATTENDANCE SUMMARY"
    );

    doc.text(
      `Period: ${month}-01 to ${endDate}`,

      15,

      40
    );

    autoTable(doc, {
      startY: 48,

      head: [
        [
          "Employee",

          "Present",

          "Half Day",

          "Absent",

          "Leave",

          "Review",

          "Hours",

          "Days",

        ],
      ],

      body: reports.map(
        (employee) => [
          `${employee.employeeCode} - ${employee.name}`,

          employee.present,

          employee.halfDay,

          employee.absent,

          employee.leave,

          employee.review,

          formatHours(
            employee.workingMinutes
          ),

          employee.totalAttendanceDays,
        ]
      ),

      styles: {
        fontSize: 8,
      },

      headStyles: {
        fillColor: [
          30,
          41,
          59,
        ],
      },
    });

    let y =
      doc.lastAutoTable.finalY + 12;

    if (
      y + 35 >
      doc.internal.pageSize.getHeight()
    ) {
      doc.addPage();

      y = 20;
    }

    doc.text(
      `Total Recorded Working Hours: ${formatHours(
        totals.workingMinutes
      )}`,

      15,

      y
    );

    doc.text(
      `Present: ${totals.present}     Half Day: ${totals.halfDay}`,

      15,

      y + 7
    );

    doc.text(
      `Absent: ${totals.absent}     Leave: ${totals.leave}`,

      15,

      y + 14
    );

    doc.save(
      `Vraj-Monthly-Attendance-${month}.pdf`
    );
  };

  // ===================================================
  // UI
  // ===================================================

  return (
    <div className="space-y-5">

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900">

        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">

          <div>

            <h2 className="text-xl font-black">
              Monthly Attendance Report
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Employee-wise working hours and attendance summary
            </p>

          </div>

          <button
            type="button"
            onClick={downloadAllPDF}
            disabled={
              loading ||
              !reports.length
            }
            className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            Download All Employees PDF
          </button>

        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">

          <div>

            <label className="mb-1 block text-sm font-bold">
              Select Month
            </label>

            <input
              type="month"
              value={month}
              max={getCurrentMonth()}
              onChange={(e) => {
                if (e.target.value) {
                  setMonth(
                    e.target.value
                  );
                }
              }}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800"
            />

          </div>

          <div>

            <label className="mb-1 block text-sm font-bold">
              Search Employee
            </label>

            <input
              type="text"
              placeholder="Employee name or code..."
              value={search}
              onChange={(e) =>
                setSearch(
                  e.target.value
                )
              }
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800"
            />

          </div>

        </div>

      </div>

      {/* SUMMARY CARDS */}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">

        {[
          [
            "Total Present",
            totals.present,
          ],

          [
            "Total Half Days",
            totals.halfDay,
          ],

          [
            "Total Absent",
            totals.absent,
          ],

          [
            "Total Leave",
            totals.leave,
          ],

          [
            "Working Hours",
            formatHours(
              totals.workingMinutes
            ),
          ],
        ].map(
          ([label, value]) => (
            <div
              key={label}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
            >

              <p className="text-xs font-bold text-slate-500">
                {label}
              </p>

              <p className="mt-2 text-2xl font-black">
                {value}
              </p>

            </div>
          )
        )}

      </div>

      {message && (
        <div className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* MONTHLY REPORT TABLE */}

      <div className="overflow-x-auto rounded-2xl border bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900">

        <table className="w-full min-w-[1100px] text-left text-sm">

          <thead>

            <tr className="border-b bg-slate-100 dark:bg-slate-800">

              {[
                "Employee",

                "Present",

                "Half Day",

                "Absent",

                "Leave",

                "Review",

                "Hours",

                "Attendance Days",

                "Action",
              ].map(
                (title) => (
                  <th
                    key={title}
                    className="p-3"
                  >
                    {title}
                  </th>
                )
              )}

            </tr>

          </thead>

          <tbody>

            {filteredReports.map(
              (employee) => (
                <tr
                  key={
                    employee.employeeId
                  }
                  className="border-b"
                >

                  <td className="p-3">

                    <p className="font-bold">
                      {employee.name}
                    </p>

                    <p className="text-xs text-slate-500">
                      {employee.employeeCode}
                    </p>

                  </td>

                  <td className="p-3 font-bold text-emerald-600">
                    {employee.present}
                  </td>

                  <td className="p-3 font-bold text-amber-600">
                    {employee.halfDay}
                  </td>

                  <td className="p-3 font-bold text-red-600">
                    {employee.absent}
                  </td>

                  <td className="p-3 font-bold text-blue-600">
                    {employee.leave}
                  </td>

                  <td className="p-3">
                    {employee.review}
                  </td>

                  <td className="p-3 font-semibold">
                    {formatHours(
                      employee.workingMinutes
                    )}
                  </td>

                  <td className="p-3 font-black">
                    {employee.totalAttendanceDays}
                  </td>

                  <td className="p-3">

                    <div className="flex gap-2">

                      <button
                        type="button"
                        onClick={() =>
                          downloadPDF(
                            employee
                          )
                        }
                        className="rounded-lg bg-blue-100 px-3 py-2 text-xs font-bold text-blue-700"
                      >
                        PDF
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          shareWhatsApp(
                            employee
                          )
                        }
                        className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                      >
                        WhatsApp
                      </button>

                    </div>

                  </td>

                </tr>
              )
            )}

            {!filteredReports.length && (
              <tr>

                <td
                  colSpan={9}
                  className="p-10 text-center text-slate-500"
                >
                  {loading
                    ? "Loading monthly report..."
                    : "No records found."}
                </td>

              </tr>
            )}

          </tbody>

        </table>

      </div>

    </div>
  );
}