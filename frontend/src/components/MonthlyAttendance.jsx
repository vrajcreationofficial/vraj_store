import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

import api from "../services/api";

const CARD =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

const INPUT =
  "w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800";

const getCurrentMonth = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  })
    .formatToParts(new Date())
    .filter((part) => part.type === "year" || part.type === "month")
    .map((part) => part.value)
    .join("-");

const money = (value) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const duration = (minutes = 0) => {
  const value = Number(minutes) || 0;

  return `${Math.floor(value / 60)}h ${value % 60}m`;
};

const time = (value) => {
  if (!value) return "-";

  return new Date(value).toLocaleTimeString(
    "en-IN",
    {
      timeZone: "Asia/Kolkata",

      hour: "2-digit",

      minute: "2-digit",

      hour12: true,
    }
  );
};

export default function MonthlyAttendance() {

  const [month, setMonth] =
    useState(getCurrentMonth);

  const [reports, setReports] =
    useState([]);

  const [search, setSearch] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  // ===================================================
  // LOAD MONTHLY REPORT
  // ===================================================

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        setLoading(true);
        setError("");
        setReports([]);

        const { data } = await api.get(
          "/attendance/monthly-report",
          {
            params: {
              month,
            },
          }
        );

        if (active) {
          setReports(data.reports || []);
        }
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.message ||
              "Unable to load monthly report."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [month]);

  // ===================================================
  // FILTER REPORTS
  // ===================================================

  const filteredReports = useMemo(() => {
    const term = search.toLowerCase().trim();

    return reports.filter((report) =>
      String(report.name || "")
        .toLowerCase()
        .includes(term) ||
      String(report.employeeCode || "")
        .toLowerCase()
        .includes(term)
    );
  }, [reports, search]);

  // ===================================================
  // TOTAL CALCULATIONS
  // ===================================================

  const totals = useMemo(
    () =>
      filteredReports.reduce(
        (result, report) => {
          result.earned += Math.round(
            Number(report.totalEarned || 0) * 100
          );

          result.advance += Math.round(
            Number(report.totalAdvance || 0) * 100
          );

          result.balance += Math.round(
            Number(report.totalBalance || 0) * 100
          );

          result.minutes += Number(
            report.workingMinutes || 0
          );

          return result;
        },
        {
          earned: 0,
          advance: 0,
          balance: 0,
          minutes: 0,
        }
      ),

    [filteredReports]
  );

  // ===================================================
  // PDF HEADER
  // ===================================================

  const addHeader = (doc, heading) => {
    const width =
      doc.internal.pageSize.getWidth();

    doc.setFillColor(15, 23, 42);

    doc.rect(
      0,
      0,
      width,
      37,
      "F"
    );

    doc.setTextColor(255, 255, 255);

    doc.setFontSize(22);

    doc.setFont("helvetica", "bold");

    doc.text(
      "VRAJ CREATION",
      width / 2,
      13,
      { align: "center" }
    );

    doc.setFontSize(12);

    doc.text(
      heading,
      width / 2,
      23,
      { align: "center" }
    );

    doc.setFontSize(9);

    doc.text(
      `Month: ${month} | Shift: 10:00 AM - 06:00 PM`,
      width / 2,
      31,
      { align: "center" }
    );

    doc.setTextColor(0, 0, 0);
  };

  // ===================================================
  // PDF FOOTER
  // ===================================================

  const addFooter = (doc) => {
    const pages = doc.getNumberOfPages();

    for (
      let page = 1;
      page <= pages;
      page++
    ) {
      doc.setPage(page);

      const width =
        doc.internal.pageSize.getWidth();

      const height =
        doc.internal.pageSize.getHeight();

      doc.setFontSize(8);

      doc.setTextColor(100);

      doc.text(
        "Vraj Creation | Employee Payment Report",
        14,
        height - 8
      );

      doc.text(
        `Page ${page} of ${pages}`,
        width - 14,
        height - 8,
        { align: "right" }
      );
    }
  };

  // ===================================================
  // EMPLOYEE PDF
  // ===================================================

  const createEmployeePDF = (report) => {
    const doc = new jsPDF({
      orientation: "portrait",

      unit: "mm",

      format: "a4",
    });

    addHeader(
      doc,
      "MONTHLY ATTENDANCE & PAYMENT REPORT"
    );

    doc.setFontSize(10);

    doc.setFont("helvetica", "normal");

    doc.text(
      `Employee Name: ${report.name}`,
      14,
      47
    );

    doc.text(
      `Employee Code: ${report.employeeCode}`,
      14,
      54
    );

    doc.text(
      `Department: ${report.department || "-"}`,
      14,
      61
    );

    autoTable(doc, {
      startY: 68,

      head: [
        ["Description", "Details"],
      ],

      body: [
        ["Total Days", report.totalDays],
        ["Present", report.present],
        ["Half Day", report.halfDay],
        ["Absent", report.absent],
        ["Leave", report.leave],
        ["Attendance Days", report.totalAttendanceDays],
        [
          "Total Working Hours",
          duration(report.workingMinutes),
        ],
        [
          "Total Earned Payment",
          `Rs. ${money(report.totalEarned)}`,
        ],
        [
          "Total Advance Payment",
          `Rs. ${money(report.totalAdvance)}`,
        ],
        [
          "Net Remaining Payment",
          `Rs. ${money(report.totalBalance)}`,
        ],
      ],

      theme: "grid",

      headStyles: {
        fillColor: [15, 23, 42],
      },

      styles: {
        fontSize: 9,
        cellPadding: 3,
      },
    });

    // Date-wise attendance and payment

    autoTable(doc, {
      startY:
        doc.lastAutoTable.finalY + 8,

      head: [
        [
          "Date",
          "In",
          "Out",
          "Hours",
          "Payment",
          "Advance",
          "Balance",
        ],
      ],

      body: (report.days || []).map(
        (day) => [
          day.date,

          time(day.punchIn),

          time(day.punchOut),

          duration(day.workingMinutes),

          day.paymentPending
            ? "Pending"
            : money(day.earnedAmount),

          money(day.advanceAmount),

          day.paymentPending
            ? "Pending"
            : money(day.balanceAmount),
        ]
      ),

      margin: {
        top: 14,
        bottom: 18,
      },

      theme: "grid",

      headStyles: {
        fillColor: [15, 23, 42],
      },

      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },

      styles: {
        fontSize: 8,
        cellPadding: 2,
        overflow: "linebreak",
      },
    });

    // Individual advance payment transactions

    const advances =
      (report.days || []).flatMap(
        (day) =>
          (day.advancePayments || []).map(
            (payment) => [
              day.date,

              `Rs. ${money(
                payment.amountPaise / 100
              )}`,

              payment.remark || "-",
            ]
          )
      );

    if (advances.length > 0) {
      autoTable(doc, {
        startY:
          doc.lastAutoTable.finalY + 8,

        head: [
          [
            "Advance Date",
            "Advance Amount",
            "Remark",
          ],
        ],

        body: advances,

        margin: {
          top: 14,
          bottom: 18,
        },

        theme: "grid",

        headStyles: {
          fillColor: [180, 83, 9],
        },

        styles: {
          fontSize: 9,
          cellPadding: 3,
        },
      });
    }

    // Monthly payment summary

    autoTable(doc, {
      startY:
        doc.lastAutoTable.finalY + 8,

      body: [
        [
          "TOTAL EARNED",
          `Rs. ${money(report.totalEarned)}`,
        ],
        [
          "TOTAL ADVANCE",
          `Rs. ${money(report.totalAdvance)}`,
        ],
        [
          "NET REMAINING",
          `Rs. ${money(report.totalBalance)}`,
        ],
      ],

      theme: "grid",

      margin: {
        top: 14,
        bottom: 18,
      },

      styles: {
        fontStyle: "bold",
        fontSize: 10,
        cellPadding: 4,
      },
    });

    if (report.paymentReviewDays > 0) {
      autoTable(doc, {
        startY:
          doc.lastAutoTable.finalY + 4,

        body: [
          [
            `Payment review required: ${report.paymentReviewDays} day(s). Totals include verified completed working time only.`,
          ],
        ],

        theme: "plain",

        styles: {
          fontSize: 9,
          textColor: [180, 83, 9],
        },
      });
    }

    addFooter(doc);

    return doc;
  };

  // ===================================================
  // DOWNLOAD EMPLOYEE PDF
  // ===================================================

  const downloadPDF = (report) => {
    const doc =
      createEmployeePDF(report);

    doc.save(
      `${report.employeeCode}-Payment-${month}.pdf`
    );
  };

  // ===================================================
  // SHARE PDF
  // ===================================================

  const sharePDF = async (report) => {
    const doc =
      createEmployeePDF(report);

    const fileName =
      `${report.employeeCode}-Payment-${month}.pdf`;

    const file = new File(
      [doc.output("blob")],
      fileName,
      {
        type: "application/pdf",
      }
    );

    try {
      if (
        navigator.share &&
        navigator.canShare?.({
          files: [file],
        })
      ) {
        await navigator.share({
          files: [file],

          title: "Employee Monthly Payment",

          text: `Vraj Creation monthly payment report - ${month}`,
        });

        return;
      }
    } catch (err) {
      if (err.name === "AbortError") {
        return;
      }
    }

    doc.save(fileName);

    setMessage(
      "PDF downloaded. Attach the PDF manually in WhatsApp."
    );
  };

  // ===================================================
  // ALL EMPLOYEE PDF
  // ===================================================

  const downloadAllPDF = () => {
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    addHeader(
      doc,
      "ALL EMPLOYEES MONTHLY PAYMENT REPORT"
    );

    autoTable(doc, {
      startY: 45,

      head: [
        [
          "Code",
          "Employee",
          "Present",
          "Half Day",
          "Absent",
          "Leave",
          "Hours",
          "Payment",
          "Advance",
          "Balance",
          "Review Days",
        ],
      ],

      body: filteredReports.map(
        (report) => [
          report.employeeCode,
          report.name,
          report.present,
          report.halfDay,
          report.absent,
          report.leave,
          duration(report.workingMinutes),
          money(report.totalEarned),
          money(report.totalAdvance),
          money(report.totalBalance),
          report.paymentReviewDays || 0,
        ]
      ),

      foot: [
        [
          "",
          "TOTAL",
          "",
          "",
          "",
          "",
          duration(totals.minutes),
          money(totals.earned / 100),
          money(totals.advance / 100),
          money(totals.balance / 100),
          "",
        ],
      ],

      theme: "grid",

      headStyles: {
        fillColor: [15, 23, 42],
      },

      footStyles: {
        fillColor: [15, 23, 42],
      },

      styles: {
        fontSize: 9,
        cellPadding: 3,
      },

      margin: {
        bottom: 18,
      },
    });

    addFooter(doc);

    doc.save(
      `Vraj-Creation-Monthly-Payment-${month}.pdf`
    );
  };

  // ===================================================
  // UI
  // ===================================================

  return (
    <div className="space-y-5">

      <div className={CARD}>

        <div className="flex flex-wrap items-center justify-between gap-3">

          <div>

            <h2 className="text-xl font-black">
              Monthly Attendance & Payment
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Working Hours: 10:00 AM – 06:00 PM
            </p>

          </div>

          <button
            type="button"
            disabled={
              loading || !filteredReports.length
            }
            onClick={downloadAllPDF}
            className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            Download All Employees PDF
          </button>

        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2">

          <input
            type="month"
            max={getCurrentMonth()}
            value={month}
            onChange={(e) =>
              setMonth(
                e.target.value || getCurrentMonth()
              )
            }
            className={INPUT}
          />

          <input
            type="search"
            placeholder="Search employee..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
            className={INPUT}
          />

        </div>

      </div>

      {error && (
        <div className="rounded-xl bg-red-50 p-4 text-red-600">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-xl bg-blue-50 p-4 text-blue-700">
          {message}
        </div>
      )}

      {/* PAYMENT SUMMARY */}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

        {[
          [
            "Total Working Hours",
            duration(totals.minutes),
            "text-slate-500",
          ],
          [
            "Total Payment",
            `₹${money(totals.earned / 100)}`,
            "text-emerald-600",
          ],
          [
            "Total Advance",
            `₹${money(totals.advance / 100)}`,
            "text-orange-600",
          ],
          [
            "Net Remaining",
            `₹${money(totals.balance / 100)}`,
            "text-blue-600",
          ],
        ].map(([label, value, color]) => (
          <div
            key={label}
            className={CARD}
          >

            <p className="text-sm text-slate-500">
              {label}
            </p>

            <h2 className={`mt-2 text-2xl font-black ${color}`}>
              {value}
            </h2>

          </div>
        ))}

      </div>

      {filteredReports.some(
        (report) => report.paymentReviewDays > 0
      ) && (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
          Some employee payments require review.
          Please complete missing attendance or
          daily wage before final payment.
        </p>
      )}

      {/* MONTHLY REPORT TABLE */}

      <div className={CARD}>

        <div className="overflow-x-auto">

          <table className="w-full min-w-[1200px] text-left text-sm">

            <thead className="bg-slate-100 dark:bg-slate-800">

              <tr>

                {[
                  "Employee",
                  "Present",
                  "Half Day",
                  "Absent",
                  "Leave",
                  "Working Hours",
                  "Payment",
                  "Advance",
                  "Remaining",
                  "Action",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="p-3"
                  >
                    {heading}
                  </th>
                ))}

              </tr>

            </thead>

            <tbody>

              {filteredReports.map((report) => (
                <tr
                  key={report.employeeId}
                  className="border-b border-slate-200 dark:border-slate-700"
                >

                  <td className="p-3">

                    <p className="font-bold">
                      {report.name}
                    </p>

                    <p className="text-xs text-slate-500">
                      {report.employeeCode}
                    </p>

                  </td>

                  <td className="p-3">
                    {report.present}
                  </td>

                  <td className="p-3">
                    {report.halfDay}
                  </td>

                  <td className="p-3">
                    {report.absent}
                  </td>

                  <td className="p-3">
                    {report.leave}
                  </td>

                  <td className="p-3">
                    {duration(report.workingMinutes)}
                  </td>

                  <td className="p-3 font-bold text-emerald-600">
                    ₹{money(report.totalEarned)}
                  </td>

                  <td className="p-3 font-bold text-orange-600">
                    ₹{money(report.totalAdvance)}
                  </td>

                  <td className="p-3 font-bold text-blue-600">

                    ₹{money(report.totalBalance)}

                    {report.paymentReviewDays > 0 && (
                      <p className="text-xs text-amber-600">
                        Review required
                      </p>
                    )}

                  </td>

                  <td className="p-3">

                    <div className="flex gap-2">

                      <button
                        type="button"
                        onClick={() =>
                          downloadPDF(report)
                        }
                        className="rounded-lg bg-blue-100 px-3 py-2 font-bold text-blue-700"
                      >
                        PDF
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          sharePDF(report)
                        }
                        className="rounded-lg bg-emerald-100 px-3 py-2 font-bold text-emerald-700"
                      >
                        WhatsApp
                      </button>

                    </div>

                  </td>

                </tr>
              ))}

              {!filteredReports.length && (
                <tr>

                  <td
                    colSpan={10}
                    className="p-10 text-center text-slate-500"
                  >
                    {loading
                      ? "Loading monthly report..."
                      : "No employee report found."}
                  </td>

                </tr>
              )}

            </tbody>

          </table>

        </div>

      </div>

    </div>
  );
}