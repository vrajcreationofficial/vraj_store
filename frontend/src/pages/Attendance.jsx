import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import * as faceapi from "face-api.js";

import api from "../services/api";
import { useAuth } from "../context/AuthContext";

import AttendanceEdit from "../components/AttendanceEdit";
import MonthlyAttendance from "../components/MonthlyAttendance";

// =====================================================
// CONSTANTS
// =====================================================

const INPUT =
  "w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-800";

const CARD =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

const BUTTON =
  "rounded-xl px-4 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50";

const getToday = () => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

const EMPTY_EMPLOYEE = {
  employeeCode: "",
  name: "",
  mobile: "",
  designation: "",
  department: "",
  joiningDate: getToday(),
};

// =====================================================
// TIME FORMAT
// =====================================================

const formatTime = (time) => {
  if (!time) return "—";

  return new Date(time).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

const formatDuration = (minutes = 0) => {
  const value = Number(minutes) || 0;

  return `${Math.floor(value / 60)}h ${value % 60}m`;
};

// =====================================================
// FACE MODELS
// =====================================================

let modelPromise;

const loadFaceModels = () => {
  if (!modelPromise) {
    modelPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri("/models"),

      faceapi.nets.faceLandmark68Net.loadFromUri("/models"),

      faceapi.nets.faceRecognitionNet.loadFromUri("/models"),
    ]).catch((error) => {
      modelPromise = null;
      throw error;
    });
  }

  return modelPromise;
};

// =====================================================
// STATUS COLORS
// =====================================================

const statusColors = {
  Present: "bg-emerald-100 text-emerald-700",

  "Half Day": "bg-amber-100 text-amber-700",

  Absent: "bg-red-100 text-red-700",

  Leave: "bg-blue-100 text-blue-700",

  "Punched In": "bg-cyan-100 text-cyan-700",

  "Short Hours": "bg-orange-100 text-orange-700",

  "Missing Punch Out": "bg-purple-100 text-purple-700",

  Pending: "bg-gray-100 text-gray-700",
};

// =====================================================
// ATTENDANCE COMPONENT
// =====================================================

export default function Attendance() {
  const { user } = useAuth();

  const isAdmin = user?.role === "admin";

  const [tab, setTab] = useState("punch");

  const [employees, setEmployees] = useState([]);

  const [records, setRecords] = useState([]);

  const [employee, setEmployee] = useState({
    ...EMPTY_EMPLOYEE,
  });

  const [date, setDate] = useState(getToday);

  const [search, setSearch] = useState("");

  const [filter, setFilter] = useState("All");

  const [selectedEmployee, setSelectedEmployee] =
    useState("");

  const [manualStatus, setManualStatus] =
    useState("Leave");

  const [remark, setRemark] = useState("");

  const [enrollFace, setEnrollFace] = useState(true);

  const [consent, setConsent] = useState(false);

  const [descriptor, setDescriptor] = useState(null);

  const [cameraActive, setCameraActive] =
    useState(false);

  const [busy, setBusy] = useState(false);

  const [message, setMessage] = useState("");

  const [error, setError] = useState("");

  const [scanStatus, setScanStatus] =
    useState("Camera is off");

  const [lastPunch, setLastPunch] =
    useState(null);

  const [editingRecord, setEditingRecord] =
    useState(null);

  const videoRef = useRef(null);

  const streamRef = useRef(null);

  const cameraVersion = useRef(0);

  const scanInProgress = useRef(false);

  const scanArmed = useRef(true);

  const emptySince = useRef(null);

  // ===================================================
  // LOAD EMPLOYEES
  // ===================================================

  const loadEmployees = async () => {
    const { data } = await api.get(
      "/attendance/employees"
    );

    setEmployees(data.employees || []);
  };

  // ===================================================
  // LOAD RECORDS
  // ===================================================

  const loadRecords = async (
    selectedDate = date
  ) => {
    const { data } = await api.get(
      "/attendance/records",
      {
        params: {
          date: selectedDate,
        },
      }
    );

    setRecords(data.records || []);
  };

  useEffect(() => {
    if (!isAdmin) return;

    loadEmployees().catch((err) => {
      setError(
        err.response?.data?.message ||
          "Unable to load employees."
      );
    });
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;

    let active = true;

    const selectedDate =
      tab === "punch" ? getToday() : date;

    api
      .get("/attendance/records", {
        params: {
          date: selectedDate,
        },
      })
      .then(({ data }) => {
        if (active) {
          setRecords(data.records || []);
        }
      })
      .catch(() => {
        if (active) {
          setError("Unable to load attendance.");
        }
      });

    return () => {
      active = false;
    };
  }, [date, isAdmin, tab]);

  // ===================================================
  // STOP CAMERA
  // ===================================================

  const stopCamera = () => {
    cameraVersion.current += 1;

    if (streamRef.current) {
      streamRef.current
        .getTracks()
        .forEach((track) => track.stop());

      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    scanArmed.current = false;
    emptySince.current = null;

    setCameraActive(false);
    setScanStatus("Camera is off");
  };

  useEffect(() => {
    if (isAdmin) return;

    stopCamera();
  }, [isAdmin]);

  useEffect(() => {
    return () => {
      cameraVersion.current += 1;

      streamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());
    };
  }, []);

  // ===================================================
  // START CAMERA
  // ===================================================

  const startCamera = async () => {
    const version = ++cameraVersion.current;

    try {
      setBusy(true);
      setError("");
      setMessage("");
      setScanStatus("Loading face scanner...");

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "Camera requires HTTPS or localhost."
        );
      }

      await loadFaceModels();

      if (version !== cameraVersion.current) {
        return;
      }

      const stream =
        await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });

      if (
        version !== cameraVersion.current ||
        !videoRef.current
      ) {
        stream
          .getTracks()
          .forEach((track) => track.stop());

        return;
      }

      streamRef.current
        ?.getTracks()
        .forEach((track) => track.stop());

      streamRef.current = stream;

      videoRef.current.srcObject = stream;

      await videoRef.current.play();

      if (version !== cameraVersion.current) {
        return;
      }

      scanArmed.current = true;
      emptySince.current = null;

      setCameraActive(true);

      setScanStatus(
        "Camera ready. Stand in front of the camera."
      );
    } catch (err) {
      if (version === cameraVersion.current) {
        stopCamera();

        setError(
          err.message || "Unable to start camera."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // DETECT FACES
  // ===================================================

  const detectFaces = async () => {
    const video = videoRef.current;

    if (!video || video.readyState < 2) {
      return [];
    }

    return faceapi
      .detectAllFaces(
        video,
        new faceapi.TinyFaceDetectorOptions({
          inputSize: 416,
          scoreThreshold: 0.5,
        })
      )
      .withFaceLandmarks()
      .withFaceDescriptors();
  };

  // ===================================================
  // AUTOMATIC FACE ATTENDANCE
  // ===================================================

  useEffect(() => {
    if (
      !isAdmin ||
      !cameraActive ||
      tab !== "punch"
    ) {
      return;
    }

    let active = true;
    let timer;

    const version = cameraVersion.current;

    const isCurrent = () =>
      active &&
      version === cameraVersion.current;

    const scanAutomatically = async () => {
      if (!isCurrent()) return;

      if (scanInProgress.current) {
        timer = setTimeout(
          scanAutomatically,
          1000
        );

        return;
      }

      scanInProgress.current = true;

      try {
        if (
          !videoRef.current ||
          videoRef.current.readyState < 2
        ) {
          return;
        }

        const faces = await detectFaces();

        if (!isCurrent()) return;

        // No face detected

        if (faces.length === 0) {
          if (emptySince.current === null) {
            emptySince.current = Date.now();
          }

          // Rearm after camera is empty for 3 seconds

          if (
            Date.now() - emptySince.current >=
            3000
          ) {
            scanArmed.current = true;

            setScanStatus(
              "Ready for next employee..."
            );
          }

          return;
        }

        emptySince.current = null;

        // Multiple faces

        if (faces.length > 1) {
          setScanStatus(
            "Only one employee at a time."
          );

          return;
        }

        // Prevent repeated scans

        if (!scanArmed.current) {
          setScanStatus(
            "Scan completed. Please step away."
          );

          return;
        }

        scanArmed.current = false;

        setScanStatus("Verifying employee...");
        setError("");
        setMessage("");

        const faceDescriptor = Array.from(
          faces[0].descriptor
        );

        // Automatic punch request

        const { data } = await api.post(
          "/attendance/auto-punch",
          {
            descriptor: faceDescriptor,
          }
        );

        if (!isCurrent()) return;

        setMessage(
          data.message ||
            "Attendance processed successfully."
        );

        if (data.recorded) {
          setLastPunch({
            name: data.employee?.name || "Employee",

            code:
              data.employee?.employeeCode || "",

            action: data.action,

            time:
              data.action === "in"
                ? data.attendance?.punchIn
                : data.attendance?.punchOut,
          });

          setScanStatus(
            data.action === "in"
              ? "Punch In Successful"
              : "Punch Out Successful"
          );

          try {
            const response = await api.get(
              "/attendance/records",
              {
                params: {
                  date: getToday(),
                },
              }
            );

            if (isCurrent()) {
              setRecords(
                response.data.records || []
              );
            }
          } catch {
            if (isCurrent()) {
              setError(
                "Attendance saved. Please refresh the records."
              );
            }
          }
        } else {
          setScanStatus(
            data.message ||
              "Attendance already recorded."
          );
        }
      } catch (err) {
        if (!isCurrent()) return;

        setError(
          err.response?.data?.message ||
            err.message ||
            "Face verification failed."
        );

        setScanStatus(
          "Verification failed. Step away and try again."
        );
      } finally {
        scanInProgress.current = false;

        if (isCurrent()) {
          timer = setTimeout(
            scanAutomatically,
            1500
          );
        }
      }
    };

    timer = setTimeout(
      scanAutomatically,
      1000
    );

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isAdmin, cameraActive, tab]);

  // ===================================================
  // CAPTURE EMPLOYEE FACE
  // ===================================================

  const registerFace = async () => {
    try {
      setBusy(true);
      setError("");
      setMessage("");

      if (!consent) {
        throw new Error(
          "Employee consent is required."
        );
      }

      if (!cameraActive) {
        throw new Error("Start camera first.");
      }

      setDescriptor(null);

      const faces = await detectFaces();

      if (faces.length === 0) {
        throw new Error(
          "Face not detected. Look at the camera."
        );
      }

      if (faces.length > 1) {
        throw new Error(
          "Only one employee should be in the frame."
        );
      }

      setDescriptor(
        Array.from(faces[0].descriptor)
      );

      setMessage(
        "Face captured successfully. Save employee details."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // REGISTER EMPLOYEE
  // ===================================================

  const handleRegister = async (e) => {
    e.preventDefault();

    try {
      setBusy(true);
      setError("");
      setMessage("");

      if (
        enrollFace &&
        (!consent || !descriptor)
      ) {
        throw new Error(
          "Capture employee face with consent first."
        );
      }

      const { data } = await api.post(
        "/attendance/employees",
        {
          ...employee,

          descriptor: enrollFace
            ? descriptor
            : null,

          consent: enrollFace && consent,
        }
      );

      setMessage(
        data.message ||
          "Employee registered successfully."
      );

      setEmployee({
        ...EMPTY_EMPLOYEE,
        joiningDate: getToday(),
      });

      setDescriptor(null);
      setConsent(false);

      stopCamera();

      await loadEmployees();
      await loadRecords();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message
      );
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // MARK ABSENT OR LEAVE
  // ===================================================

  const handleMarkStatus = async (e) => {
    e.preventDefault();

    try {
      setBusy(true);
      setError("");
      setMessage("");

      if (!selectedEmployee) {
        throw new Error(
          "Please select employee."
        );
      }

      const { data } = await api.post(
        "/attendance/mark-status",
        {
          employeeId: selectedEmployee,
          date,
          status: manualStatus,
          remark,
        }
      );

      setMessage(data.message);
      setRemark("");

      await loadRecords();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message
      );
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // CLEAR ABSENT OR LEAVE
  // ===================================================

  const clearStatus = async (employeeId) => {
    if (!window.confirm("Clear this status?")) {
      return;
    }

    try {
      setBusy(true);
      setError("");
      setMessage("");

      const { data } = await api.post(
        "/attendance/clear-status",
        {
          employeeId,
          date,
        }
      );

      setMessage(data.message);

      await loadRecords();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message
      );
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // REMOVE FACE DATA
  // ===================================================

  const removeFace = async (id) => {
    const confirmed = window.confirm(
      "Remove this employee's registered face data?"
    );

    if (!confirmed) return;

    try {
      setBusy(true);
      setError("");
      setMessage("");

      const { data } = await api.delete(
        `/attendance/employees/${id}/face`
      );

      setMessage(data.message);

      await loadEmployees();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message
      );
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // TAB CHANGE
  // ===================================================

  const changeTab = (value) => {
    stopCamera();

    setTab(value);
    setDescriptor(null);
    setConsent(false);
    setMessage("");
    setError("");
    setEditingRecord(null);
  };

  // ===================================================
  // STATISTICS
  // ===================================================

  const stats = useMemo(
    () => ({
      total: records.length,

      present: records.filter(
        (r) => r.status === "Present"
      ).length,

      halfDay: records.filter(
        (r) => r.status === "Half Day"
      ).length,

      absent: records.filter(
        (r) => r.status === "Absent"
      ).length,

      leave: records.filter(
        (r) => r.status === "Leave"
      ).length,

      punchedIn: records.filter(
        (r) => r.status === "Punched In"
      ).length,
    }),
    [records]
  );

  // ===================================================
  // FILTER RECORDS
  // ===================================================

  const filteredRecords = useMemo(() => {
    const term = search.trim().toLowerCase();

    return records.filter((record) => {
      const matchesSearch =
        String(record.name || "")
          .toLowerCase()
          .includes(term) ||
        String(record.employeeCode || "")
          .toLowerCase()
          .includes(term);

      const matchesStatus =
        filter === "All" ||
        record.status === filter;

      return matchesSearch && matchesStatus;
    });
  }, [records, search, filter]);

  // ===================================================
  // ADMIN CHECK
  // ===================================================

  if (!isAdmin) {
    return (
      <div className={CARD}>
        Admin access required.
      </div>
    );
  }

  // ===================================================
  // UI
  // ===================================================

  return (
    <div className="space-y-6 text-slate-800 dark:text-slate-100">

      {/* PAGE HEADER */}

      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>
          <h1 className="text-3xl font-black">
            Employee Attendance
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Vraj Creation Employee Attendance Management
          </p>
        </div>

        <div className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-700">
          Working Hours: 08:00 AM – 06:00 PM
        </div>

      </div>

      {/* STATISTICS */}

      {tab !== "monthly" && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">

          {[
            ["Total Employees", stats.total, "text-slate-600"],
            ["Present", stats.present, "text-emerald-600"],
            ["Half Day", stats.halfDay, "text-amber-600"],
            ["Absent", stats.absent, "text-red-600"],
            ["Leave", stats.leave, "text-blue-600"],
            ["Punched In", stats.punchedIn, "text-cyan-600"],
          ].map(([label, count, color]) => (
            <div key={label} className={CARD}>

              <p className="text-sm font-medium text-slate-500">
                {label}
              </p>

              <h2 className={`mt-2 text-3xl font-black ${color}`}>
                {count}
              </h2>

            </div>
          ))}

        </div>
      )}

      {/* TABS */}

      <div className="flex flex-wrap gap-2">

        {[
          ["punch", "Automatic Attendance"],
          ["register", "Register Employee"],
          ["records", "Daily Attendance"],
          ["monthly", "Monthly Report"],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            disabled={busy}
            onClick={() => changeTab(value)}
            className={`${BUTTON} ${
              tab === value
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}

      </div>

      {/* MESSAGES */}

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 font-semibold text-emerald-700"
        >
          {message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 font-semibold text-red-700"
        >
          {error}
        </div>
      )}

      {/* FACE SCANNER */}

      {(tab === "punch" || tab === "register") && (
        <div className={CARD}>

          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">

            <h2 className="text-lg font-bold">
              {tab === "punch"
                ? "Automatic Face Scanner"
                : "Register Employee Face"}
            </h2>

            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                cameraActive
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              {cameraActive
                ? "● Camera Active"
                : "● Camera Offline"}
            </span>

          </div>

          {/* CAMERA VIDEO */}

          <div className="relative mx-auto max-w-xl overflow-hidden rounded-2xl bg-slate-950">

            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="aspect-video w-full object-cover"
              style={{
                transform: "scaleX(-1)",
              }}
            />

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white">

                <span className="text-5xl">
                  📷
                </span>

                <p className="text-sm">
                  Camera is off
                </p>

              </div>
            )}

            {cameraActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">

                <div className="h-[75%] w-[45%] rounded-[35%] border-2 border-emerald-400" />

              </div>
            )}

          </div>

          {/* SCAN STATUS */}

          {tab === "punch" && (
            <div className="mt-4 text-center">

              <p
                role="status"
                className={`font-bold ${
                  cameraActive
                    ? "text-emerald-600"
                    : "text-slate-500"
                }`}
              >
                {scanStatus}
              </p>

            </div>
          )}

          {/* CAMERA CONTROLS */}

          <div className="mt-5 flex justify-center gap-3">

            <button
              type="button"
              disabled={busy || cameraActive}
              onClick={startCamera}
              className={`${BUTTON} bg-slate-900 text-white`}
            >
              {busy && !cameraActive
                ? "Loading..."
                : "Start Camera"}
            </button>

            <button
              type="button"
              disabled={busy || !cameraActive}
              onClick={stopCamera}
              className={`${BUTTON} bg-red-100 text-red-700`}
            >
              Stop Camera
            </button>

          </div>

        </div>
      )}

      {/* AUTOMATIC ATTENDANCE */}

      {tab === "punch" && (
        <>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">

            <h2 className="text-lg font-bold text-emerald-800">
              Automatic Attendance System
            </h2>

            <p className="mt-2 text-sm text-emerald-700">
              Look at the camera to record attendance automatically.
              After scanning, step away from the camera.
            </p>

          </div>

          {/* LAST PUNCH */}

          {lastPunch && (
            <div className={CARD}>

              <div className="flex flex-wrap items-center justify-between gap-4">

                <div>

                  <p className="text-sm text-slate-500">
                    Last Successful Attendance
                  </p>

                  <h2 className="mt-1 text-2xl font-black">
                    {lastPunch.name}
                  </h2>

                  <p className="text-sm text-slate-500">
                    {lastPunch.code}
                  </p>

                </div>

                <div className="text-right">

                  <span
                    className={`rounded-full px-4 py-2 text-sm font-bold ${
                      lastPunch.action === "in"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {lastPunch.action === "in"
                      ? "✓ Punch In"
                      : "✓ Punch Out"}
                  </span>

                  <p className="mt-4 text-lg font-bold">
                    {formatTime(lastPunch.time)}
                  </p>

                </div>

              </div>

            </div>
          )}

        </>
      )}

      {/* REGISTER EMPLOYEE */}

      {tab === "register" && (
        <>

          <form
            onSubmit={handleRegister}
            className={CARD}
          >

            <h2 className="mb-5 text-xl font-bold">
              Register New Employee
            </h2>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">

              {[
                ["employeeCode", "Employee Code"],
                ["name", "Employee Name"],
                ["mobile", "Mobile Number"],
                ["designation", "Designation"],
                ["department", "Department"],
              ].map(([field, label]) => (
                <div key={field}>

                  <label className="mb-1 block text-sm font-bold">
                    {label}
                  </label>

                  <input
                    type={field === "mobile" ? "tel" : "text"}
                    className={INPUT}
                    disabled={busy}
                    value={employee[field]}
                    required={
                      field === "name" ||
                      field === "employeeCode"
                    }
                    onChange={(e) => {
                      setEmployee((prev) => ({
                        ...prev,
                        [field]: e.target.value,
                      }));

                      if (
                        field === "name" ||
                        field === "employeeCode"
                      ) {
                        setDescriptor(null);
                        setConsent(false);
                      }
                    }}
                  />

                </div>
              ))}

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Joining Date
                </label>

                <input
                  type="date"
                  value={employee.joiningDate}
                  required
                  disabled={busy}
                  className={INPUT}
                  onChange={(e) =>
                    setEmployee((prev) => ({
                      ...prev,
                      joiningDate: e.target.value,
                    }))
                  }
                />

              </div>

            </div>

            {/* FACE REGISTRATION */}

            <div className="mt-6 rounded-xl border border-slate-200 p-4 dark:border-slate-700">

              <label className="flex items-center gap-2 text-sm font-bold">

                <input
                  type="checkbox"
                  checked={enrollFace}
                  disabled={busy}
                  onChange={(e) => {
                    setEnrollFace(e.target.checked);
                    setDescriptor(null);
                    setConsent(false);
                  }}
                />

                Enable Face Attendance

              </label>

              {enrollFace && (
                <>

                  <label className="mt-4 flex items-start gap-2 text-sm">

                    <input
                      type="checkbox"
                      checked={consent}
                      disabled={busy}
                      onChange={(e) => {
                        setConsent(e.target.checked);

                        if (!e.target.checked) {
                          setDescriptor(null);
                        }
                      }}
                    />

                    Employee has agreed to face enrollment.
                    Attendance can also be entered by an administrator.

                  </label>

                  <button
                    type="button"
                    disabled={
                      !cameraActive ||
                      !consent ||
                      busy
                    }
                    onClick={registerFace}
                    className={`${BUTTON} mt-4 bg-blue-600 text-white`}
                  >
                    {descriptor
                      ? "Recapture Face"
                      : "Capture Employee Face"}
                  </button>

                  {descriptor && (
                    <p className="mt-3 font-bold text-emerald-600">
                      ✓ Face captured successfully.
                    </p>
                  )}

                </>
              )}

            </div>

            <button
              type="submit"
              disabled={busy}
              className={`${BUTTON} mt-5 bg-slate-900 text-white`}
            >
              {busy ? "Saving..." : "Save Employee"}
            </button>

          </form>

          {/* REGISTERED EMPLOYEES */}

          <div className={CARD}>

            <h2 className="mb-4 text-lg font-bold">
              Registered Employees ({employees.length})
            </h2>

            <div className="overflow-x-auto">

              <table className="w-full min-w-[700px] text-left text-sm">

                <thead className="bg-slate-100 dark:bg-slate-800">

                  <tr>

                    {[
                      "Employee Code",
                      "Employee Name",
                      "Mobile",
                      "Department",
                      "Face Status",
                      "Action",
                    ].map((title) => (
                      <th key={title} className="p-3">
                        {title}
                      </th>
                    ))}

                  </tr>

                </thead>

                <tbody>

                  {employees.map((emp) => (
                    <tr
                      key={emp._id}
                      className="border-b border-slate-200"
                    >

                      <td className="p-3">
                        {emp.employeeCode}
                      </td>

                      <td className="p-3 font-bold">
                        {emp.name}
                      </td>

                      <td className="p-3">
                        {emp.mobile || "—"}
                      </td>

                      <td className="p-3">
                        {emp.department || "—"}
                      </td>

                      <td className="p-3">

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            emp.faceRegistered
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          {emp.faceRegistered
                            ? "Registered"
                            : "Not Registered"}
                        </span>

                      </td>

                      <td className="p-3">

                        {emp.faceRegistered && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => removeFace(emp._id)}
                            className="font-bold text-red-600"
                          >
                            Remove Face Data
                          </button>
                        )}

                      </td>

                    </tr>
                  ))}

                  {employees.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="p-8 text-center text-slate-500"
                      >
                        No employees registered.
                      </td>
                    </tr>
                  )}

                </tbody>

              </table>

            </div>

          </div>

        </>
      )}

      {/* DAILY ATTENDANCE */}

      {tab === "records" && (
        <>

          {/* FILTERS */}

          <div className={`${CARD} grid gap-3 md:grid-cols-3`}>

            <input
              type="date"
              value={date}
              max={getToday()}
              className={INPUT}
              onChange={(e) =>
                setDate(e.target.value || getToday())
              }
            />

            <input
              type="text"
              placeholder="Search employee..."
              value={search}
              className={INPUT}
              onChange={(e) =>
                setSearch(e.target.value)
              }
            />

            <select
              value={filter}
              className={INPUT}
              onChange={(e) =>
                setFilter(e.target.value)
              }
            >

              {[
                "All",
                "Present",
                "Half Day",
                "Absent",
                "Leave",
                "Punched In",
                "Short Hours",
                "Missing Punch Out",
                "Pending",
              ].map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}

            </select>

          </div>

          {/* MARK ABSENT OR LEAVE */}

          <form
            onSubmit={handleMarkStatus}
            className={CARD}
          >

            <h2 className="mb-4 text-lg font-bold">
              Mark Absent / Leave
            </h2>

            <div className="grid gap-3 lg:grid-cols-4">

              <select
                value={selectedEmployee}
                required
                className={INPUT}
                onChange={(e) =>
                  setSelectedEmployee(e.target.value)
                }
              >

                <option value="">
                  Select Employee
                </option>

                {employees.map((emp) => (
                  <option
                    key={emp._id}
                    value={emp._id}
                  >
                    {emp.employeeCode} — {emp.name}
                  </option>
                ))}

              </select>

              <select
                value={manualStatus}
                className={INPUT}
                onChange={(e) =>
                  setManualStatus(e.target.value)
                }
              >
                <option value="Leave">
                  Leave
                </option>

                <option value="Absent">
                  Absent
                </option>
              </select>

              <input
                value={remark}
                required={manualStatus === "Leave"}
                placeholder="Reason / remark"
                className={INPUT}
                onChange={(e) =>
                  setRemark(e.target.value)
                }
              />

              <button
                type="submit"
                disabled={busy}
                className={`${BUTTON} bg-amber-600 text-white`}
              >
                Save Status
              </button>

            </div>

          </form>

          {/* ATTENDANCE TABLE */}

          <div className={CARD}>

            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">

              <h2 className="text-lg font-bold">
                Daily Attendance — {date}
              </h2>

              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    setError("");
                    await loadRecords();
                  } catch {
                    setError(
                      "Unable to refresh report."
                    );
                  }
                }}
                className={`${BUTTON} bg-slate-900 text-white`}
              >
                Refresh
              </button>

            </div>

            <div className="overflow-x-auto">

              <table className="w-full min-w-[1000px] text-left text-sm">

                <thead className="bg-slate-100 dark:bg-slate-800">

                  <tr>

                    {[
                      "Code",
                      "Employee",
                      "Punch In",
                      "Punch Out",
                      "Working Hours",
                      "Status",
                      "Remark",
                      "Action",
                    ].map((heading) => (
                      <th key={heading} className="p-3">
                        {heading}
                      </th>
                    ))}

                  </tr>

                </thead>

                <tbody>

                  {filteredRecords.map((record) => (
                    <tr
                      key={record.employeeId}
                      className="border-b border-slate-200"
                    >

                      <td className="p-3">
                        {record.employeeCode}
                      </td>

                      <td className="p-3 font-bold">
                        {record.name}
                      </td>

                      <td className="p-3 font-semibold text-emerald-600">
                        {formatTime(record.punchIn)}
                      </td>

                      <td className="p-3 font-semibold text-red-600">
                        {formatTime(record.punchOut)}
                      </td>

                      <td className="p-3 font-semibold">
                        {record.punchIn && record.punchOut
                          ? formatDuration(record.workingMinutes)
                          : "—"}
                      </td>

                      <td className="p-3">

                        <span
                          className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${
                            statusColors[record.status] ||
                            statusColors.Pending
                          }`}
                        >
                          {record.status}
                        </span>

                      </td>

                      <td className="p-3">
                        {record.remark || "—"}
                      </td>

                      <td className="p-3">

                        <div className="flex items-center gap-2">

                          {/* EDIT BUTTON */}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              setEditingRecord({
                                ...record,
                                date: record.date || date,
                              })
                            }
                            className="rounded-lg bg-blue-100 px-4 py-2 text-xs font-bold text-blue-700 hover:bg-blue-200"
                          >
                            Edit
                          </button>

                          {record.manualStatus && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                clearStatus(record.employeeId)
                              }
                              className="rounded-lg bg-red-100 px-3 py-2 text-xs font-bold text-red-700"
                            >
                              Clear
                            </button>
                          )}

                        </div>

                      </td>

                    </tr>
                  ))}

                  {filteredRecords.length === 0 && (
                    <tr>

                      <td
                        colSpan={8}
                        className="p-10 text-center text-slate-500"
                      >
                        No attendance records found.
                      </td>

                    </tr>
                  )}

                </tbody>

              </table>

            </div>

          </div>

        </>
      )}

      {/* MONTHLY ATTENDANCE REPORT */}

      {tab === "monthly" && (
        <MonthlyAttendance />
      )}

      {/* EDIT ATTENDANCE MODAL */}

      {editingRecord && (
        <AttendanceEdit
          record={editingRecord}
          onClose={() =>
            setEditingRecord(null)
          }
          onSaved={async () => {
            setEditingRecord(null);

            setError("");

            setMessage(
              "Attendance updated successfully."
            );

            try {
              await loadRecords();
            } catch {
              setError(
                "Attendance saved. Please refresh records."
              );
            }
          }}
        />
      )}

    </div>
  );
}