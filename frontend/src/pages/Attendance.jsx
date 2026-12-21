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
import { createPortal } from "react-dom";
// =====================================================
// COMMON CLASSES
// =====================================================

const INPUT =
  "w-full rounded-xl border border-slate-300 bg-white p-3 text-sm outline-none transition focus:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white";

const CARD =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900";

const BUTTON =
  "rounded-xl px-4 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50";

// =====================================================
// DATE HELPERS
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
// EMPTY EMPLOYEE
// =====================================================

const createEmptyEmployee = () => ({
  employeeCode: "",

  name: "",

  mobile: "",

  designation: "",

  department: "",

  joiningDate: getToday(),

  dailyWage: "",
});

// =====================================================
// FORMAT TIME
// =====================================================

const formatTime = (time) => {
  if (!time) return "—";

  return new Date(time).toLocaleTimeString(
    "en-IN",
    {
      timeZone: "Asia/Kolkata",

      hour: "2-digit",

      minute: "2-digit",

      hour12: true,
    }
  );
};

// =====================================================
// FORMAT DURATION
// =====================================================

const formatDuration = (minutes = 0) => {
  const value =
    Number(minutes) || 0;

  return `${Math.floor(
    value / 60
  )}h ${value % 60}m`;
};

// =====================================================
// FORMAT MONEY
// =====================================================

const formatMoney = (amount) =>
  Number(amount || 0).toLocaleString(
    "en-IN",
    {
      style: "currency",

      currency: "INR",

      minimumFractionDigits: 2,

      maximumFractionDigits: 2,
    }
  );

// =====================================================
// GET CURRENT EMPLOYEE WAGE
// =====================================================

const getCurrentWage = (employee) => {
  const rates = [
    ...(employee.wageRates || []),
  ]
    .filter(
      (rate) =>
        rate.effectiveDate <= getToday()
    )
    .sort((a, b) =>
      b.effectiveDate.localeCompare(
        a.effectiveDate
      )
    );

  return rates.length
    ? rates[0].dailyWagePaise / 100
    : null;
};

// =====================================================
// MONEY VALIDATION
// =====================================================

const isValidAmount = (amount) =>
  /^\d+(\.\d{1,2})?$/.test(
    String(amount).trim()
  ) &&
  Number(amount) > 0 &&
  Number(amount) <= 1000000;

// =====================================================
// FACE MODEL LOADING
// =====================================================

let modelPromise;

const loadFaceModels = () => {
  if (!modelPromise) {
    modelPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(
        "/models"
      ),

      faceapi.nets.faceLandmark68Net.loadFromUri(
        "/models"
      ),

      faceapi.nets.faceRecognitionNet.loadFromUri(
        "/models"
      ),
    ]).catch((error) => {
      modelPromise = null;

      throw error;
    });
  }

  return modelPromise;
};

// =====================================================
// ATTENDANCE COMPONENT
// =====================================================

export default function Attendance() {
  const { user } = useAuth();

  const isAdmin =
    user?.role === "admin";

  // ===================================================
  // STATES
  // ===================================================

  const [tab, setTab] =
    useState("punch");

  const [employees, setEmployees] =
    useState([]);

  const [records, setRecords] =
    useState([]);

  const [employee, setEmployee] =
    useState(createEmptyEmployee);

  const [date, setDate] =
    useState(getToday);

  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState("All");

  const [
    selectedEmployee,
    setSelectedEmployee,
  ] = useState("");

  const [
    manualStatus,
    setManualStatus,
  ] = useState("Leave");

  const [remark, setRemark] =
    useState("");

  const [enrollFace, setEnrollFace] =
    useState(true);

  const [consent, setConsent] =
    useState(false);

  const [descriptor, setDescriptor] =
    useState(null);

  const [
    cameraActive,
    setCameraActive,
  ] = useState(false);

  const [busy, setBusy] =
    useState(false);

  const [recordsLoading, setRecordsLoading] =
    useState(false);

  // Use one popup for all success, warning and error messages.
  const [notification, setNotification] = useState(null);

  const notify = (type, value) => {
    setNotification((previous) => {
      if (value) {
        return { type, text: String(value) };
      }

      return previous?.type === type ? null : previous;
    });
  };

  const setMessage = (value) => notify("success", value);
  const setError = (value) => notify("error", value);
  const setWarning = (value) => notify("warning", value);

  useEffect(() => {
    if (!notification) return;

    const timer = setTimeout(
      () => setNotification(null),
      notification.type === "error" ? 10000 : 7000
    );

    return () => clearTimeout(timer);
  }, [notification]);

  const [scanStatus, setScanStatus] =
    useState("Camera is off");

  const [lastPunch, setLastPunch] =
    useState(null);

  const [
    editingRecord,
    setEditingRecord,
  ] = useState(null);

  // ===================================================
  // PAYMENT MODAL STATES
  // ===================================================

  const [
    wageEmployee,
    setWageEmployee,
  ] = useState(null);

  const [
    wageForm,
    setWageForm,
  ] = useState({
    dailyWage: "",

    effectiveDate: getToday(),
  });

  // ===================================================
  // ADVANCE PAYMENT MODAL STATES
  // ===================================================

  const [
    advanceRecord,
    setAdvanceRecord,
  ] = useState(null);

  const [editingAdvance, setEditingAdvance] = useState(null);

  const [advanceForm, setAdvanceForm] = useState({
    amount: "",
    remark: "",
    reason: "",
  });

  // For edits, replace the original transaction amount in the preview.
  // For a new advance, add the entered amount to the existing total.
  const oldAdvancePaise = Number(editingAdvance?.amountPaise || 0);
  const previousAdvancePaise = Number(
    advanceRecord?.advancePaise ??
      Math.round(Number(advanceRecord?.advanceAmount || 0) * 100)
  );

  const enteredAdvancePaise = isValidAmount(advanceForm.amount)
    ? Math.round(Number(advanceForm.amount) * 100)
    : oldAdvancePaise;

  const nextAdvancePaise =
    previousAdvancePaise - oldAdvancePaise + enteredAdvancePaise;

  const earnedPaise = Number(
    advanceRecord?.earnedPaise ??
      Math.round(Number(advanceRecord?.earnedAmount || 0) * 100)
  );

  const nextBalancePaise = earnedPaise - nextAdvancePaise;

  // ===================================================
  // CAMERA REFERENCES
  // ===================================================

  const videoRef =
    useRef(null);

  const streamRef =
    useRef(null);

  const cameraVersion =
    useRef(0);

  const scanInProgress =
    useRef(false);

  const scanArmed =
    useRef(true);

  const emptySince =
    useRef(null);

  const recordsRequest =
    useRef(0);

  // ===================================================
  // LOAD EMPLOYEES
  // ===================================================

  const loadEmployees = async () => {
    const { data } =
      await api.get(
        "/attendance/employees"
      );

    setEmployees(
      data.employees || []
    );
  };

  // ===================================================
  // LOAD DAILY ATTENDANCE
  // ===================================================

  const loadRecords = async (
    selectedDate = date
  ) => {
    const requestId =
      ++recordsRequest.current;

    setRecordsLoading(true);

    try {
      const { data } =
        await api.get(
          "/attendance/records",
          {
            params: {
              date: selectedDate,
            },
          }
        );

      if (
        requestId ===
        recordsRequest.current
      ) {
        setRecords(
          data.records || []
        );
      }
    } finally {
      if (
        requestId ===
        recordsRequest.current
      ) {
        setRecordsLoading(false);
      }
    }
  };

  // ===================================================
  // INITIAL DATA LOAD
  // ===================================================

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

    if (tab === "monthly") return;

    setRecords([]);

    const selectedDate =
      tab === "punch"
        ? getToday()
        : date;

    let active = true;

    loadRecords(
      selectedDate
    ).catch((err) => {
      if (active) {
        setError(
          err.response?.data?.message ||
            "Unable to load attendance."
        );
      }
    });

    return () => {
      active = false;

      recordsRequest.current++;
    };
  }, [
    isAdmin,
    date,
    tab,
  ]);

  // Refresh daily attendance after the backend scheduler runs.
  useEffect(() => {
    if (!isAdmin || tab !== "records" || busy || editingRecord || advanceRecord || wageEmployee) return;
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (!active || inFlight || document.hidden) return;
      inFlight = true;
      const requestId = ++recordsRequest.current;
      try {
        const { data } = await api.get("/attendance/records", { params: { date } });
        if (active && requestId === recordsRequest.current) {
          setRecords(data.records || []);
        }
      } catch {
        // Keep existing records if a background refresh fails.
      } finally {
        if (active && requestId === recordsRequest.current) setRecordsLoading(false);
        inFlight = false;
      }
    };
    const timer = setInterval(refresh, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [isAdmin, tab, date, busy, editingRecord, advanceRecord, wageEmployee]);

  // ===================================================
  // STOP CAMERA
  // ===================================================

  const stopCamera = () => {
    cameraVersion.current++;

    if (streamRef.current) {
      streamRef.current
        .getTracks()
        .forEach(
          (track) => track.stop()
        );

      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject =
        null;
    }

    scanArmed.current = false;

    emptySince.current = null;

    setCameraActive(false);

    setScanStatus(
      "Camera is off"
    );
  };

  useEffect(() => {
    if (!isAdmin) {
      stopCamera();
    }
  }, [isAdmin]);

  useEffect(() => {
    return () => {
      cameraVersion.current++;

      recordsRequest.current++;

      streamRef.current
        ?.getTracks()
        .forEach(
          (track) => track.stop()
        );
    };
  }, []);

  // ===================================================
  // START CAMERA
  // ===================================================

  const startCamera = async () => {
    const version =
      ++cameraVersion.current;

    try {
      setBusy(true);

      setError("");

      setMessage("");

      setScanStatus(
        "Loading face scanner..."
      );

      if (
        !navigator.mediaDevices
          ?.getUserMedia
      ) {
        throw new Error(
          "Camera requires HTTPS or localhost."
        );
      }

      await loadFaceModels();

      if (
        version !==
        cameraVersion.current
      ) {
        return;
      }

      const stream =
        await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",

            width: {
              ideal: 640,
            },

            height: {
              ideal: 480,
            },
          },

          audio: false,
        });

      if (
        version !==
          cameraVersion.current ||
        !videoRef.current
      ) {
        stream
          .getTracks()
          .forEach(
            (track) => track.stop()
          );

        return;
      }

      streamRef.current
        ?.getTracks()
        .forEach(
          (track) => track.stop()
        );

      streamRef.current = stream;

      videoRef.current.srcObject =
        stream;

      await videoRef.current.play();

      if (
        version !==
        cameraVersion.current
      ) {
        return;
      }

      scanArmed.current = true;

      emptySince.current = null;

      setCameraActive(true);

      setScanStatus(
        "Camera ready. Look at the camera."
      );
    } catch (err) {
      if (
        version ===
        cameraVersion.current
      ) {
        stopCamera();

        setError(
          err.message ||
            "Unable to start camera."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // FACE DETECTION
  // ===================================================

  const detectFaces = async () => {
    const video =
      videoRef.current;

    if (
      !video ||
      video.readyState < 2
    ) {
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

    const version =
      cameraVersion.current;

    const isCurrent = () =>
      active &&
      version === cameraVersion.current;

    const scanAutomatically = async () => {
      if (!isCurrent()) return;

      if (
        scanInProgress.current
      ) {
        timer = setTimeout(
          scanAutomatically,

          1000
        );

        return;
      }

      scanInProgress.current =
        true;

      try {
        if (
          !videoRef.current ||
          videoRef.current.readyState < 2
        ) {
          return;
        }

        const faces =
          await detectFaces();

        if (!isCurrent()) return;

        // NO FACE

        if (
          faces.length === 0
        ) {
          if (
            emptySince.current === null
          ) {
            emptySince.current =
              Date.now();
          }

          // Ready after 3 seconds empty camera

          if (
            Date.now() -
              emptySince.current >=
            3000
          ) {
            scanArmed.current =
              true;

            setScanStatus(
              "Ready for next employee..."
            );
          }

          return;
        }

        emptySince.current =
          null;

        // MULTIPLE FACES

        if (
          faces.length > 1
        ) {
          setScanStatus(
            "Only one employee at a time."
          );

          return;
        }

        // DUPLICATE PROTECTION

        if (
          !scanArmed.current
        ) {
          setScanStatus(
            "Scan completed. Please step away."
          );

          return;
        }

        scanArmed.current =
          false;

        setScanStatus(
          "Verifying employee..."
        );

        setError("");

        setMessage("");

        const faceDescriptor =
          Array.from(
            faces[0].descriptor
          );

        const { data } =
          await api.post(
            "/attendance/auto-punch",
            {
              descriptor:
                faceDescriptor,
            }
          );

        if (!isCurrent()) return;

        if (data.recorded) {
          setMessage(data.message || "Attendance processed.");
          setLastPunch({
            name:
              data.employee?.name ||
              "Employee",

            code:
              data.employee?.employeeCode ||
              "",

            action:
              data.action,

            time:
              data.action === "in"
                ? data.attendance?.punchIn
                : data.attendance?.punchOut,

            payment:
              data.earnedAmount,

            advance:
              data.advanceAmount,

            balance:
              data.balanceAmount,

            wageConfigured:
              data.wageConfigured,

            paymentPending:
              data.paymentPending,
          });

          setScanStatus(
            data.action === "in"
              ? "Punch In Successful"
              : "Punch Out Successful"
          );

          const requestId =
            ++recordsRequest.current;

          try {
            const response =
              await api.get(
                "/attendance/records",
                {
                  params: {
                    date: getToday(),
                  },
                }
              );

            if (
              isCurrent() &&
              requestId === recordsRequest.current
            ) {
              setRecords(
                response.data.records ||
                  []
              );
            }
          } catch {
            if (isCurrent()) {
              setError(
                "Attendance saved. Please refresh records."
              );
            }
          } finally {
            if (
              isCurrent() &&
              requestId === recordsRequest.current
            ) {
              setRecordsLoading(false);
            }
          }
        } else {
          const warning =
            data.message || "Attendance already recorded.";

          setWarning(warning);
          setScanStatus(warning);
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
        scanInProgress.current =
          false;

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
  }, [
    isAdmin,
    cameraActive,
    tab,
  ]);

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
        throw new Error(
          "Start camera first."
        );
      }

      setDescriptor(null);

      const faces =
        await detectFaces();

      if (
        faces.length === 0
      ) {
        throw new Error(
          "Face not detected. Look at camera."
        );
      }

      if (
        faces.length > 1
      ) {
        throw new Error(
          "Only one employee should be in the frame."
        );
      }

      setDescriptor(
        Array.from(
          faces[0].descriptor
        )
      );

      setMessage(
        "Face captured successfully. Save employee details."
      );
    } catch (err) {
      setError(
        err.message
      );
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // REGISTER EMPLOYEE
  // ===================================================

  const handleRegister = async (
    e
  ) => {
    e.preventDefault();

    try {
      setBusy(true);

      setError("");

      setMessage("");

      if (
        !isValidAmount(
          employee.dailyWage
        )
      ) {
        throw new Error(
          "Enter a valid daily payment."
        );
      }

      if (
        enrollFace &&
        (
          !consent ||
          !descriptor
        )
      ) {
        throw new Error(
          "Capture employee face with consent first."
        );
      }

      const { data } =
        await api.post(
          "/attendance/employees",
          {
            ...employee,

            dailyWage:
              employee.dailyWage,

            descriptor:
              enrollFace
                ? descriptor
                : null,

            consent:
              enrollFace &&
              consent,
          }
        );

      setMessage(
        data.message ||
          "Employee registered successfully."
      );

      setEmployee(
        createEmptyEmployee()
      );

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
  // OPEN PAYMENT EDIT MODAL
  // ===================================================

  const openWageModal = (emp) => {
    const currentWage =
      getCurrentWage(emp);

    setWageEmployee(emp);

    setWageForm({
      dailyWage:
        currentWage ?? "",

      effectiveDate:
        currentWage === null
          ? emp.joiningDate
          : getToday(),
    });

    setError("");

    setMessage("");
  };

  // ===================================================
  // UPDATE DAILY PAYMENT
  // ===================================================

  const handleUpdateWage = async (
    e
  ) => {
    e.preventDefault();

    if (
      !wageEmployee ||
      !isValidAmount(
        wageForm.dailyWage
      )
    ) {
      setError(
        "Enter a valid daily payment."
      );

      return;
    }

    try {
      setBusy(true);

      setError("");

      setMessage("");

      const { data } =
        await api.put(
          `/attendance/employees/${wageEmployee._id}/wage`,

          wageForm
        );

      setWageEmployee(null);

      setMessage(
        data.message ||
          "Daily payment updated successfully."
      );

      try {
        await loadEmployees();

        await loadRecords();
      } catch {
        setError(
          "Payment updated. Please refresh records."
        );
      }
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
  // OPEN ADVANCE PAYMENT MODAL
  // ===================================================

  const selectAdvanceForEdit = (payment) => {
    setEditingAdvance(payment);
    setAdvanceForm({
      amount: (Number(payment.amountPaise) / 100).toFixed(2),
      remark: payment.remark || "",
      reason: "",
    });
    setNotification(null);
  };

  const resetAdvanceForm = () => {
    setEditingAdvance(null);
    setAdvanceForm({
      amount: "",
      remark: "",
      reason: "",
    });
  };

  const closeAdvanceModal = () => {
    setAdvanceRecord(null);
    resetAdvanceForm();
  };

  const openAdvanceModal = (record, payment = null) => {
    setAdvanceRecord({
      ...record,
      date: record.date || date,
    });

    resetAdvanceForm();
    setNotification(null);

    if (payment) {
      selectAdvanceForEdit(payment);
    }
  };

  // ===================================================
  // ADD / UPDATE ADVANCE PAYMENT
  // ===================================================

  const handleAdvancePayment = async (e) => {
    e.preventDefault();

    if (busy) return;

    if (!advanceRecord || !isValidAmount(advanceForm.amount)) {
      setError("Enter a valid advance amount.");
      return;
    }

    if (editingAdvance && !advanceForm.reason.trim()) {
      setError("Enter the reason for editing this payment.");
      return;
    }

    const confirmed = window.confirm(
      editingAdvance
        ? `Update ${advanceRecord.name}'s advance from ${formatMoney(editingAdvance.amountPaise / 100)} to ${formatMoney(advanceForm.amount)}?`
        : `Confirm advance payment of ${formatMoney(advanceForm.amount)} to ${advanceRecord.name}?`
    );

    if (!confirmed) return;

    try {
      setBusy(true);
      setNotification(null);

      const payload = {
        employeeId: advanceRecord.employeeId,
        date: advanceRecord.date,
        amount: advanceForm.amount,
        remark: advanceForm.remark,
      };

      const { data } = editingAdvance
        ? await api.put(
            `/attendance/advance-payment/${editingAdvance._id}`,
            {
              ...payload,
              reason: advanceForm.reason,
              expectedAmountPaise: editingAdvance.amountPaise,
              expectedRemark: editingAdvance.remark || "",
            }
          )
        : await api.post("/attendance/advance-payment", payload);

      closeAdvanceModal();

      setMessage(
        data.message ||
          (editingAdvance
            ? "Advance payment updated successfully."
            : "Advance payment added successfully.")
      );

      try {
        await loadRecords(advanceRecord.date);
      } catch {
        setWarning("Payment saved. Please refresh attendance records.");
      }
    } catch (err) {
      if (err.response?.status === 409) {
        closeAdvanceModal();

        try {
          await loadRecords(advanceRecord.date);
        } catch {
          // Original conflict remains visible in the popup.
        }
      }

      setError(
        err.response?.data?.message ||
          err.message ||
          "Unable to save advance payment."
      );
    } finally {
      setBusy(false);
    }
  };

  // ===================================================
  // MARK ABSENT / LEAVE
  // ===================================================

  const handleMarkStatus = async (
    e
  ) => {
    e.preventDefault();

    try {
      setBusy(true);

      setError("");

      setMessage("");

      if (!selectedEmployee) {
        throw new Error(
          "Select employee first."
        );
      }

      const { data } =
        await api.post(
          "/attendance/mark-status",
          {
            employeeId:
              selectedEmployee,

            date,

            status:
              manualStatus,

            remark,
          }
        );

      setMessage(
        data.message
      );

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
  // CLEAR STATUS
  // ===================================================

  const clearStatus = async (
    employeeId
  ) => {
    if (
      !window.confirm(
        "Clear this attendance status?"
      )
    ) {
      return;
    }

    try {
      setBusy(true);

      setError("");

      const { data } =
        await api.post(
          "/attendance/clear-status",
          {
            employeeId,

            date,
          }
        );

      setMessage(
        data.message
      );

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

  const removeFace = async (
    id
  ) => {
    const confirmed =
      window.confirm(
        "Remove employee's registered face data?"
      );

    if (!confirmed) return;

    try {
      setBusy(true);

      setError("");

      const { data } =
        await api.delete(
          `/attendance/employees/${id}/face`
        );

      setMessage(
        data.message
      );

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
    if (value === tab) return;

    stopCamera();

    recordsRequest.current++;

    setTab(value);

    setConsent(false);

    setDescriptor(null);

    setNotification(null);

    setEditingRecord(null);

    closeAdvanceModal();

    setWageEmployee(null);
  };

  // ===================================================
  // ATTENDANCE STATISTICS
  // ===================================================

  const stats = useMemo(
    () => ({
      total:
        records.length,

      present:
        records.filter(
          (r) =>
            r.status === "Present"
        ).length,

      halfDay:
        records.filter(
          (r) =>
            r.status === "Half Day"
        ).length,

      absent:
        records.filter(
          (r) =>
            r.status === "Absent"
        ).length,

      leave:
        records.filter(
          (r) =>
            r.status === "Leave"
        ).length,

      punchedIn:
        records.filter(
          (r) =>
            r.status === "Punched In"
        ).length,
    }),

    [records]
  );

  // ===================================================
  // FILTER DAILY ATTENDANCE
  // ===================================================

  const filteredRecords =
    useMemo(() => {
      const term =
        search.toLowerCase().trim();

      return records.filter(
        (record) => {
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

          return (
            matchesSearch &&
            matchesStatus
          );
        }
      );
    }, [
      records,

      search,

      filter,
    ]);

  // ===================================================
  // DAILY PAYMENT TOTALS
  // ===================================================

  const paymentTotals =
    useMemo(
      () =>
        records.reduce(
          (total, record) => {
            total.earned +=
              Number(
                record.earnedPaise || 0
              );

            total.advance +=
              Number(
                record.advancePaise || 0
              );

            total.balance +=
              Number(
                record.balancePaise || 0
              );

            total.minutes +=
              Number(
                record.workingMinutes || 0
              );

            return total;
          },
          {
            earned: 0,

            advance: 0,

            balance: 0,

            minutes: 0,
          }
        ),

      [records]
    );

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
  // MAIN UI
  // ===================================================

  return (
    <div className="space-y-6 text-slate-800 dark:text-slate-100">

      {/* ==============================================
          PAGE HEADER
      ============================================== */}

      <div className="flex flex-wrap items-center justify-between gap-4">

        <div>

          <h1 className="text-3xl font-black">
            Employee Attendance
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Vraj Creation Employee Attendance & Payment Management
          </p>

        </div>

        <div className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-700">

          Working Hours: 10:00 AM – 06:00 PM (Auto Punch Out)

        </div>

      </div>

      {/* ==============================================
          STATISTICS CARDS
      ============================================== */}

      {tab !== "monthly" && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">

          {[
            [
              "Total Employees",
              stats.total,
              "text-slate-600 dark:text-slate-300",
            ],

            [
              "Present",
              stats.present,
              "text-emerald-600",
            ],

            [
              "Half Day",
              stats.halfDay,
              "text-amber-600",
            ],

            [
              "Absent",
              stats.absent,
              "text-red-600",
            ],

            [
              "Leave",
              stats.leave,
              "text-blue-600",
            ],

            [
              "Punched In",
              stats.punchedIn,
              "text-cyan-600",
            ],
          ].map(
            ([label, count, color]) => (
              <div
                key={label}
                className={CARD}
              >

                <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {label}
                </p>

                <h2 className={`mt-2 text-3xl font-black ${color}`}>
                  {count}
                </h2>

              </div>
            )
          )}

        </div>
      )}

      {/* ==============================================
          NAVIGATION TABS
      ============================================== */}

      <div className="flex flex-wrap gap-2">

        {[
          [
            "punch",
            "Automatic Attendance",
          ],

          [
            "register",
            "Register Employee",
          ],

          [
            "records",
            "Daily Attendance",
          ],

          [
            "monthly",
            "Monthly Report",
          ],
        ].map(
          ([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={busy}
              onClick={() =>
                changeTab(value)
              }
              className={`${BUTTON} ${
                tab === value
                  ? "bg-slate-900 text-white dark:bg-blue-600"
                  : "border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              }`}
            >
              {label}
            </button>
          )
        )}

      </div>

      {/* ==============================================
          SUCCESS / ERROR MESSAGES
      ============================================== */}

      {notification &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-0 top-5 z-[2147483647] flex justify-center px-4">
            <div
              role={notification.type === "success" ? "status" : "alert"}
              aria-live={notification.type === "success" ? "polite" : "assertive"}
              className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border p-4 shadow-2xl ${
                notification.type === "error"
                  ? "border-red-300 bg-red-50 text-red-900"
                  : notification.type === "warning"
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-emerald-300 bg-emerald-50 text-emerald-900"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl font-bold text-white ${
                  notification.type === "error"
                    ? "bg-red-600"
                    : notification.type === "warning"
                      ? "bg-amber-600"
                      : "bg-emerald-600"
                }`}
              >
                {notification.type === "success" ? "✓" : "!"}
              </span>

              <div className="min-w-0 flex-1">
                <p className="font-black">
                  {notification.type === "error"
                    ? "Error"
                    : notification.type === "warning"
                      ? "Notice"
                      : "Success"}
                </p>
                <p className="mt-1 break-words text-sm font-medium">
                  {notification.text}
                </p>
              </div>

              <button
                type="button"
                aria-label="Close notification"
                onClick={() => setNotification(null)}
                className="shrink-0 rounded-lg px-2 py-1 text-lg font-bold hover:bg-black/10"
              >
                ×
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* ==============================================
          CAMERA SECTION
      ============================================== */}

      {(
        tab === "punch" ||
        tab === "register"
      ) && (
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
                transform:
                  "scaleX(-1)",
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
            <p
              role="status"
              className={`mt-4 text-center font-bold ${
                cameraActive
                  ? "text-emerald-600"
                  : "text-slate-500"
              }`}
            >
              {scanStatus}
            </p>
          )}

          {/* CAMERA CONTROLS */}

          <div className="mt-5 flex justify-center gap-3">

            <button
              type="button"
              disabled={
                busy ||
                cameraActive
              }
              onClick={
                startCamera
              }
              className={`${BUTTON} bg-slate-900 text-white dark:bg-blue-600`}
            >

              {busy && !cameraActive
                ? "Loading..."
                : "Start Camera"}

            </button>

            <button
              type="button"
              disabled={
                busy ||
                !cameraActive
              }
              onClick={
                stopCamera
              }
              className={`${BUTTON} bg-red-100 text-red-700`}
            >
              Stop Camera
            </button>

          </div>

        </div>
      )}

      {/* ==============================================
          AUTOMATIC ATTENDANCE
      ============================================== */}

      {tab === "punch" && (
        <>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center dark:border-emerald-900 dark:bg-emerald-950">

            <h2 className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
              Automatic Attendance System
            </h2>

            <p className="mt-2 text-sm text-emerald-600 dark:text-emerald-400">
              Look at the camera to record attendance automatically.
              After scanning, step away from the camera.
            </p>

          </div>

          {/* LAST SUCCESSFUL PUNCH */}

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

                  <p className="mt-4 font-bold">
                    {formatTime(lastPunch.time)}
                  </p>

                </div>

              </div>

              {/* PAYMENT AFTER PUNCH OUT */}

              {lastPunch.action === "out" &&
                lastPunch.wageConfigured &&
                !lastPunch.paymentPending && (
                <div className="mt-5 grid gap-3 border-t pt-5 md:grid-cols-3 dark:border-slate-700">

                  <div className="rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950">

                    <p className="text-xs font-bold text-emerald-600">
                      Earned Payment
                    </p>

                    <h3 className="mt-2 text-xl font-black text-emerald-600">
                      {formatMoney(
                        lastPunch.payment
                      )}
                    </h3>

                  </div>

                  <div className="rounded-xl bg-orange-50 p-4 dark:bg-orange-950">

                    <p className="text-xs font-bold text-orange-600">
                      Advance Payment
                    </p>

                    <h3 className="mt-2 text-xl font-black text-orange-600">
                      {formatMoney(
                        lastPunch.advance
                      )}
                    </h3>

                  </div>

                  <div className="rounded-xl bg-blue-50 p-4 dark:bg-blue-950">

                    <p className="text-xs font-bold text-blue-600">
                      Remaining Payment
                    </p>

                    <h3 className="mt-2 text-xl font-black text-blue-600">
                      {formatMoney(
                        lastPunch.balance
                      )}
                    </h3>

                  </div>

                </div>
              )}

              {lastPunch.action === "out" &&
                !lastPunch.wageConfigured && (
                  <p className="mt-4 text-sm font-bold text-amber-600">
                    Set employee daily payment to calculate earnings.
                  </p>
                )}

            </div>
          )}

        </>
      )}

      {/* ==============================================
          REGISTER EMPLOYEE
      ============================================== */}

      {tab === "register" && (
        <>

          <form
            onSubmit={
              handleRegister
            }
            className={CARD}
          >

            <h2 className="mb-5 text-xl font-bold">
              Register New Employee
            </h2>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">

              {[
                [
                  "employeeCode",
                  "Employee Code",
                ],

                [
                  "name",
                  "Employee Name",
                ],

                [
                  "mobile",
                  "Mobile Number",
                ],

                [
                  "designation",
                  "Designation",
                ],

                [
                  "department",
                  "Department",
                ],
              ].map(
                ([field, label]) => (
                  <div key={field}>

                    <label className="mb-1 block text-sm font-bold">
                      {label}
                    </label>

                    <input
                      type={
                        field === "mobile"
                          ? "tel"
                          : "text"
                      }
                      className={INPUT}
                      disabled={busy}
                      value={
                        employee[field]
                      }
                      required={
                        field === "employeeCode" ||
                        field === "name"
                      }
                      onChange={(e) => {
                        setEmployee(
                          (prev) => ({
                            ...prev,

                            [field]:
                              e.target.value,
                          })
                        );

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
                )
              )}

              {/* JOINING DATE */}

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Joining Date
                </label>

                <input
                  type="date"
                  required
                  disabled={busy}
                  value={
                    employee.joiningDate
                  }
                  className={INPUT}
                  onChange={(e) =>
                    setEmployee(
                      (prev) => ({
                        ...prev,

                        joiningDate:
                          e.target.value,
                      })
                    )
                  }
                />

              </div>

              {/* DAILY PAYMENT */}

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Daily Payment (₹)
                </label>

                <input
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  required
                  disabled={busy}
                  placeholder="Enter daily payment e.g. 600"
                  value={
                    employee.dailyWage
                  }
                  className={INPUT}
                  onChange={(e) =>
                    setEmployee(
                      (prev) => ({
                        ...prev,

                        dailyWage:
                          e.target.value,
                      })
                    )
                  }
                />

              </div>

              {/* HOURLY PAYMENT */}

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Hourly Payment (₹)
                </label>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-400">

                  {formatMoney(
                    Number(
                      employee.dailyWage || 0
                    ) / 8
                  )}

                  {" / Hour"}

                </div>

              </div>

              {/* HALF DAY PAYMENT */}

              <div>

                <label className="mb-1 block text-sm font-bold">
                  4 Hours Payment (₹)
                </label>

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-400">

                  {formatMoney(
                    Number(
                      employee.dailyWage || 0
                    ) / 2
                  )}

                </div>

              </div>

            </div>

            {/* ========================================
                FACE REGISTRATION
            ======================================== */}

            <div className="mt-6 rounded-xl border border-slate-200 p-4 dark:border-slate-700">

              <label className="flex items-center gap-2 text-sm font-bold">

                <input
                  type="checkbox"
                  checked={
                    enrollFace
                  }
                  disabled={busy}
                  onChange={(e) => {
                    setEnrollFace(
                      e.target.checked
                    );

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
                        setConsent(
                          e.target.checked
                        );

                        if (
                          !e.target.checked
                        ) {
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
                    onClick={
                      registerFace
                    }
                    className={`${BUTTON} mt-4 bg-blue-600 text-white`}
                  >

                    {descriptor
                      ? "Recapture Face"
                      : "Capture Employee Face"}

                  </button>

                  {descriptor && (
                    <p className="mt-3 text-sm font-bold text-emerald-600">
                      ✓ Face captured successfully.
                    </p>
                  )}

                </>
              )}

            </div>

            <button
              type="submit"
              disabled={busy}
              className={`${BUTTON} mt-5 bg-slate-900 text-white dark:bg-blue-600`}
            >

              {busy
                ? "Saving..."
                : "Save Employee"}

            </button>

          </form>

          {/* ============================================
              REGISTERED EMPLOYEES TABLE
          ============================================ */}

          <div className={CARD}>

            <h2 className="mb-4 text-lg font-bold">
              Registered Employees ({employees.length})
            </h2>

            <div className="overflow-x-auto">

              <table className="w-full min-w-[1000px] text-left text-sm">

                <thead className="bg-slate-100 dark:bg-slate-800">

                  <tr>

                    {[
                      "Employee Code",

                      "Employee Name",

                      "Mobile",

                      "Department",

                      "Face Status",

                      "Daily Payment",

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

                  {employees.map(
                    (emp) => (
                      <tr
                        key={
                          emp._id
                        }
                        className="border-b border-slate-200 dark:border-slate-700"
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

                        {/* FACE STATUS */}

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

                        {/* DAILY PAYMENT */}

                        <td className="p-3">

                          <p className="font-black text-emerald-600">

                            {getCurrentWage(emp) !== null
                              ? formatMoney(
                                  getCurrentWage(emp)
                                )
                              : "Not Set"}

                          </p>

                          {getCurrentWage(emp) !== null && (
                            <p className="mt-1 text-xs text-slate-500">

                              {formatMoney(
                                getCurrentWage(emp) / 8
                              )}

                              {" / Hour"}

                            </p>
                          )}

                        </td>

                        {/* ACTIONS */}

                        <td className="p-3">

                          <div className="flex flex-wrap items-center gap-2">

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                openWageModal(emp)
                              }
                              className="rounded-lg bg-blue-100 px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-200"
                            >

                              {getCurrentWage(emp) === null
                                ? "Set Payment"
                                : "Edit Payment"}

                            </button>

                            {emp.faceRegistered && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  removeFace(emp._id)
                                }
                                className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600"
                              >
                                Remove Face Data
                              </button>
                            )}

                          </div>

                        </td>

                      </tr>
                    )
                  )}

                  {!employees.length && (
                    <tr>

                      <td
                        colSpan={7}
                        className="p-10 text-center text-slate-500"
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

      {/* ==============================================
          DAILY ATTENDANCE
      ============================================== */}

      {tab === "records" && (
        <>

          {/* FILTERS */}

          <div className={`${CARD} grid gap-3 md:grid-cols-3`}>

            <input
              type="date"
              value={date}
              max={getToday()}
              disabled={busy}
              className={INPUT}
              onChange={(e) =>
                setDate(
                  e.target.value ||
                    getToday()
                )
              }
            />

            <input
              type="search"
              placeholder="Search employee..."
              value={search}
              className={INPUT}
              onChange={(e) =>
                setSearch(
                  e.target.value
                )
              }
            />

            <select
              value={filter}
              className={INPUT}
              onChange={(e) =>
                setFilter(
                  e.target.value
                )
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
              ].map(
                (status) => (
                  <option
                    key={status}
                    value={status}
                  >
                    {status}
                  </option>
                )
              )}

            </select>

          </div>

          {/* ============================================
              DAILY PAYMENT SUMMARY
          ============================================ */}

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">

            <div className={CARD}>

              <p className="text-sm font-medium text-slate-500">
                Total Working Hours
              </p>

              <h2 className="mt-2 text-2xl font-black">

                {formatDuration(
                  paymentTotals.minutes
                )}

              </h2>

            </div>

            <div className={CARD}>

              <p className="text-sm font-medium text-slate-500">
                Total Payment
              </p>

              <h2 className="mt-2 text-2xl font-black text-emerald-600">

                {formatMoney(
                  paymentTotals.earned / 100
                )}

              </h2>

            </div>

            <div className={CARD}>

              <p className="text-sm font-medium text-slate-500">
                Total Advance Payment
              </p>

              <h2 className="mt-2 text-2xl font-black text-orange-600">

                {formatMoney(
                  paymentTotals.advance / 100
                )}

              </h2>

            </div>

            <div className={CARD}>

              <p className="text-sm font-medium text-slate-500">
                Recorded Net Balance
              </p>

              <h2 className={`mt-2 text-2xl font-black ${
                paymentTotals.balance < 0
                  ? "text-red-600"
                  : "text-blue-600"
              }`}>

                {formatMoney(
                  paymentTotals.balance / 100
                )}

              </h2>

            </div>

          </div>

          {/* PENDING PAYMENT NOTICE */}

          {records.some(
            (record) =>
              record.paymentPending ||
              !record.wageConfigured
          ) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-400">
              Some employee payments are pending.
              Complete missing attendance or set the daily payment.
            </div>
          )}

          {/* ============================================
              MARK ABSENT / LEAVE
          ============================================ */}

          <form
            onSubmit={
              handleMarkStatus
            }
            className={CARD}
          >

            <h2 className="mb-4 font-bold">
              Mark Absent / Leave
            </h2>

            <div className="grid gap-3 lg:grid-cols-4">

              <select
                value={
                  selectedEmployee
                }
                required
                disabled={busy}
                className={INPUT}
                onChange={(e) =>
                  setSelectedEmployee(
                    e.target.value
                  )
                }
              >

                <option value="">
                  Select Employee
                </option>

                {employees
                  .filter(
                    (emp) =>
                      emp.joiningDate <= date
                  )
                  .map(
                    (emp) => (
                      <option
                        key={emp._id}
                        value={emp._id}
                      >

                        {emp.employeeCode} — {emp.name}

                      </option>
                    )
                  )}

              </select>

              <select
                value={
                  manualStatus
                }
                className={INPUT}
                disabled={busy}
                onChange={(e) =>
                  setManualStatus(
                    e.target.value
                  )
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
                required={
                  manualStatus === "Leave"
                }
                disabled={busy}
                placeholder="Reason / remark"
                className={INPUT}
                onChange={(e) =>
                  setRemark(
                    e.target.value
                  )
                }
              />

              <button
                disabled={busy}
                type="submit"
                className={`${BUTTON} bg-amber-600 text-white hover:bg-amber-700`}
              >
                Save Status
              </button>

            </div>

          </form>

          {/* ============================================
              DAILY ATTENDANCE TABLE
          ============================================ */}

          <div className={CARD}>

            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">

              <h2 className="text-lg font-bold">
                Daily Attendance — {date}
              </h2>

              <button
                type="button"
                disabled={
                  busy ||
                  recordsLoading
                }
                onClick={async () => {
                  try {
                    setError("");

                    await loadRecords();
                  } catch {
                    setError(
                      "Unable to refresh records."
                    );
                  }
                }}
                className={`${BUTTON} bg-slate-900 text-white dark:bg-blue-600`}
              >

                {recordsLoading
                  ? "Loading..."
                  : "Refresh"}

              </button>

            </div>

            <div className="overflow-x-auto">

              <table className="w-full min-w-[1300px] text-left text-sm">

                <thead className="bg-slate-100 dark:bg-slate-800">

                  <tr>

                    {[
                      "Code",

                      "Employee",

                      "Punch In",

                      "Punch Out",

                      "Working Hours",

                      "Payment",

                      "Advance Payment",

                      "Remaining",

                      "Remark",

                      "Action",
                    ].map(
                      (heading) => (
                        <th
                          key={heading}
                          className="whitespace-nowrap p-3"
                        >
                          {heading}
                        </th>
                      )
                    )}

                  </tr>

                </thead>

                <tbody>

                  {filteredRecords.map(
                    (record) => (
                      <tr
                        key={
                          record.employeeId
                        }
                        className="border-b border-slate-200 transition hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
                      >

                        {/* EMPLOYEE CODE */}

                        <td className="p-3">
                          {record.employeeCode}
                        </td>

                        {/* NAME */}

                        <td className="p-3">

                          <p className="font-bold">
                            {record.name}
                          </p>

                          <p className="mt-1 text-xs text-slate-500">

                            {record.wageConfigured
                              ? `${formatMoney(record.dailyWage)} / Day`
                              : "Payment not set"}

                          </p>

                        </td>

                        {/* PUNCH IN */}

                        <td className="whitespace-nowrap p-3 font-semibold text-emerald-600">

                          {formatTime(
                            record.punchIn
                          )}

                        </td>

                        {/* PUNCH OUT */}

                        <td className="whitespace-nowrap p-3 font-semibold text-red-600">

                          {formatTime(
                            record.punchOut
                          )}
                          {record.punchOutMethod === "Auto" && (
                            <span className="mt-1 block w-fit rounded-md bg-blue-100 px-2 py-1 text-xs font-bold text-blue-700">
                              Auto Punch Out
                            </span>
                          )}

                        </td>

                        {/* WORKING HOURS */}

                        <td className="whitespace-nowrap p-3 font-bold">

                          {record.punchIn &&
                          record.punchOut
                            ? formatDuration(
                                record.workingMinutes
                              )
                            : "—"}

                        </td>

                        {/* EARNED PAYMENT */}

                        <td className="p-3">

                          {!record.wageConfigured ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                const emp =
                                  employees.find(
                                    (item) =>
                                      String(item._id) ===
                                      String(record.employeeId)
                                  );

                                if (emp) {
                                  openWageModal(emp);
                                } else {
                                  setError(
                                    "Employee not found."
                                  );
                                }
                              }}
                              className="rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-700"
                            >
                              Set Payment
                            </button>
                          ) : record.paymentPending ? (
                            <span className="font-bold text-amber-600">
                              Pending
                            </span>
                          ) : (
                            <span className="whitespace-nowrap font-black text-emerald-600">

                              {formatMoney(
                                record.earnedAmount
                              )}

                            </span>
                          )}

                        </td>

                        {/* ADVANCE PAYMENT */}

                        <td className="p-3">

                          <div className="flex flex-wrap items-center gap-2">

                            <span className="whitespace-nowrap font-bold text-orange-600">

                              {formatMoney(
                                record.advanceAmount
                              )}

                            </span>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                openAdvanceModal(
                                  record
                                )
                              }
                              className="whitespace-nowrap rounded-lg bg-orange-100 px-3 py-2 text-xs font-bold text-orange-700 transition hover:bg-orange-200"
                            >
                              + Advance
                            </button>

                            {record.advancePayments?.length > 0 && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  openAdvanceModal(
                                    record,
                                    record.advancePayments.length === 1
                                      ? record.advancePayments[0]
                                      : null
                                  )
                                }
                                className="whitespace-nowrap rounded-lg bg-blue-100 px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-200"
                              >
                                Edit
                              </button>
                            )}

                          </div>

                        </td>

                        {/* REMAINING PAYMENT */}

                        <td className="p-3">

                          {record.paymentPending ||
                          !record.wageConfigured ? (
                            <span className="font-bold text-amber-600">
                              Pending
                            </span>
                          ) : (
                            <span
                              className={`whitespace-nowrap font-black ${
                                record.balanceAmount < 0
                                  ? "text-red-600"
                                  : "text-blue-600"
                              }`}
                            >

                              {formatMoney(
                                record.balanceAmount
                              )}

                            </span>
                          )}

                        </td>

                        {/* REMARK */}

                        <td className="p-3">

                          {record.manualStatus && (
                            <p className="mb-1 text-xs font-bold text-amber-600">
                              {record.manualStatus}
                            </p>
                          )}

                          {record.remark || "—"}

                        </td>

                        {/* EDIT ACTION */}

                        <td className="p-3">

                          <div className="flex flex-wrap gap-2">

                            <button
                              type="button"
                              disabled={
                                busy ||
                                recordsLoading
                              }
                              onClick={() =>
                                setEditingRecord({
                                  ...record,

                                  date:
                                    record.date ||
                                    date,
                                })
                              }
                              className="rounded-lg bg-blue-100 px-4 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-200"
                            >
                              Edit
                            </button>

                            {record.manualStatus && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  clearStatus(
                                    record.employeeId
                                  )
                                }
                                className="rounded-lg bg-red-100 px-3 py-2 text-xs font-bold text-red-700"
                              >
                                Clear
                              </button>
                            )}

                          </div>

                        </td>

                      </tr>
                    )
                  )}

                  {!filteredRecords.length && (
                    <tr>

                      <td
                        colSpan={10}
                        className="p-10 text-center text-slate-500"
                      >

                        {recordsLoading
                          ? "Loading attendance..."
                          : "No attendance records found."}

                      </td>

                    </tr>
                  )}

                </tbody>

              </table>

            </div>

          </div>

        </>
      )}

      {/* ==============================================
          MONTHLY REPORT
      ============================================== */}

      {tab === "monthly" && (
        <MonthlyAttendance />
      )}

      {/* ==============================================
          ATTENDANCE EDIT MODAL
      ============================================== */}

      {editingRecord && (
        <AttendanceEdit
          record={
            editingRecord
          }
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

      {/* ==============================================
          EMPLOYEE PAYMENT EDIT POPUP
      ============================================== */}

      {wageEmployee && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="wage-modal-title"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"
          >

            <div className="mb-5 flex items-center justify-between">

              <h2
                id="wage-modal-title"
                className="text-xl font-black"
              >
                Update Daily Payment
              </h2>

              <button
                type="button"
                disabled={busy}
                aria-label="Close"
                onClick={() =>
                  setWageEmployee(null)
                }
                className="rounded-lg bg-slate-100 px-3 py-2 font-bold text-slate-600 dark:bg-slate-800 dark:text-white"
              >
                ✕
              </button>

            </div>

            <div className="mb-5 rounded-xl bg-slate-100 p-4 dark:bg-slate-800">

              <p className="text-lg font-bold">
                {wageEmployee.name}
              </p>

              <p className="text-sm text-slate-500">
                {wageEmployee.employeeCode}
              </p>

              <p className="mt-2 text-sm font-semibold">
                Working Hours: 8 Hours / Day
              </p>

            </div>


            <form
              onSubmit={
                handleUpdateWage
              }
              className="space-y-4"
            >

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Daily Payment (₹)
                </label>

                <input
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  required
                  autoFocus
                  disabled={busy}
                  value={
                    wageForm.dailyWage
                  }
                  className={INPUT}
                  onChange={(e) =>
                    setWageForm(
                      (prev) => ({
                        ...prev,

                        dailyWage:
                          e.target.value,
                      })
                    )
                  }
                />

              </div>

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Applicable From
                </label>

                <input
                  type="date"
                  min={
                    wageEmployee.joiningDate
                  }
                  max={getToday()}
                  required
                  disabled={busy}
                  value={
                    wageForm.effectiveDate
                  }
                  className={INPUT}
                  onChange={(e) =>
                    setWageForm(
                      (prev) => ({
                        ...prev,

                        effectiveDate:
                          e.target.value,
                      })
                    )
                  }
                />

                <p className="mt-2 text-xs text-slate-500">
                  Payment will be calculated using this rate from the selected date until the next wage rate.
                </p>

              </div>

              {/* PAYMENT PREVIEW */}

              <div className="grid grid-cols-2 gap-3">

                <div className="rounded-xl bg-emerald-50 p-4 dark:bg-emerald-950">

                  <p className="text-xs font-bold text-emerald-600">
                    Per Hour
                  </p>

                  <h3 className="mt-2 text-xl font-black text-emerald-600">

                    {formatMoney(
                      Number(
                        wageForm.dailyWage || 0
                      ) / 8
                    )}

                  </h3>

                </div>

                <div className="rounded-xl bg-amber-50 p-4 dark:bg-amber-950">

                  <p className="text-xs font-bold text-amber-600">
                    4 Hours Payment
                  </p>

                  <h3 className="mt-2 text-xl font-black text-amber-600">

                    {formatMoney(
                      Number(
                        wageForm.dailyWage || 0
                      ) / 2
                    )}

                  </h3>

                </div>

              </div>

              <div className="flex justify-end gap-3">

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setWageEmployee(null)
                  }
                  className={`${BUTTON} bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-white`}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className={`${BUTTON} bg-blue-600 text-white hover:bg-blue-700`}
                >

                  {busy
                    ? "Saving..."
                    : "Update Payment"}

                </button>

              </div>

            </form>

          </div>

        </div>
      )}

      {/* ==============================================
          DAILY ADVANCE PAYMENT POPUP
      ============================================== */}

      {advanceRecord && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="advance-modal-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"
          >

            <div className="mb-5 flex items-center justify-between">

              <h2
                id="advance-modal-title"
                className="text-xl font-black"
              >
                {editingAdvance ? "Edit Advance Payment" : "Advance Payment"}
              </h2>

              <button
                type="button"
                disabled={busy}
                aria-label="Close"
                onClick={closeAdvanceModal}
                className="rounded-lg bg-slate-100 px-3 py-2 font-bold text-slate-600 dark:bg-slate-800 dark:text-white"
              >
                ✕
              </button>

            </div>

            {/* EMPLOYEE DETAILS */}

            <div className="mb-5 rounded-xl bg-slate-100 p-4 dark:bg-slate-800">

              <h3 className="text-lg font-bold">
                {advanceRecord.name}
              </h3>

              <p className="text-sm text-slate-500">
                {advanceRecord.employeeCode}
              </p>

              <p className="mt-2 text-sm font-bold">
                Date: {advanceRecord.date}
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">

                <div>

                  <p className="text-xs text-slate-500">
                    Earned Payment
                  </p>

                  <p className="font-bold text-emerald-600">

                    {advanceRecord.paymentPending ||
                    !advanceRecord.wageConfigured
                      ? "Pending"
                      : formatMoney(
                          advanceRecord.earnedAmount
                        )}

                  </p>

                </div>

                <div>

                  <p className="text-xs text-slate-500">
                    Previous Advance
                  </p>

                  <p className="font-bold text-orange-600">

                    {formatMoney(
                      advanceRecord.advanceAmount
                    )}

                  </p>

                </div>

              </div>

            </div>

            {/* PREVIOUS DAILY ADVANCES */}

            {advanceRecord.advancePayments?.length > 0 && (
              <div className="mb-5">

                <h3 className="mb-3 text-sm font-bold">
                  Advance Transactions — {advanceRecord.date}
                </h3>

                <div className="space-y-2">

                  {advanceRecord.advancePayments.map(
                    (payment, index) => (
                      <div
                        key={
                          payment._id ||
                          index
                        }
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm ${
                          editingAdvance?._id === payment._id
                            ? "border-blue-400 bg-blue-50 dark:bg-blue-950"
                            : "border-slate-200 dark:border-slate-700"
                        }`}
                      >

                        <div>

                          <p className="font-bold">

                            {payment.remark ||
                              "Advance Payment"}

                          </p>

                          <p className="text-xs text-slate-500">

                            {payment.paidAt
                              ? new Date(
                                  payment.paidAt
                                ).toLocaleString(
                                  "en-IN",
                                  {
                                    timeZone:
                                      "Asia/Kolkata",
                                  }
                                )
                              : ""}

                          </p>

                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-bold text-orange-600">
                            {formatMoney(payment.amountPaise / 100)}
                          </span>

                          <button
                            type="button"
                            disabled={busy || !payment._id}
                            onClick={() => selectAdvanceForEdit(payment)}
                            className="rounded-lg bg-blue-100 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-200 disabled:opacity-50"
                          >
                            {editingAdvance?._id === payment._id ? "Selected" : "Edit"}
                          </button>
                        </div>

                      </div>
                    )
                  )}

                </div>

              </div>
            )}


            {/* ADVANCE FORM */}

            {editingAdvance && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-800 dark:bg-blue-950 dark:text-blue-200">
                <span>
                  Editing existing payment: <strong>{formatMoney(oldAdvancePaise / 100)}</strong>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={resetAdvanceForm}
                  className="shrink-0 rounded-lg border border-blue-300 px-3 py-2 font-bold"
                >
                  + New Advance
                </button>
              </div>
            )}

            <form
              onSubmit={
                handleAdvancePayment
              }
              className="space-y-4"
            >

              <div>

                <label className="mb-1 block text-sm font-bold">
                  {editingAdvance ? "Updated Advance Amount (₹)" : "New Advance Amount (₹)"}
                </label>

                <input
                  type="number"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  required
                  autoFocus
                  disabled={busy}
                  placeholder="Enter advance amount"
                  value={
                    advanceForm.amount
                  }
                  className={INPUT}
                  onChange={(e) =>
                    setAdvanceForm(
                      (prev) => ({
                        ...prev,

                        amount:
                          e.target.value,
                      })
                    )
                  }
                />

              </div>

              <div>

                <label className="mb-1 block text-sm font-bold">
                  Remark (Optional)
                </label>

                <textarea
                  rows={3}
                  disabled={busy}
                  placeholder="Enter payment remark..."
                  maxLength={500}
                  value={
                    advanceForm.remark
                  }
                  className={INPUT}
                  onChange={(e) =>
                    setAdvanceForm(
                      (prev) => ({
                        ...prev,

                        remark:
                          e.target.value,
                      })
                    )
                  }
                />

              </div>

              {editingAdvance && (
                <div>
                  <label className="mb-1 block text-sm font-bold">
                    Reason for Editing *
                  </label>
                  <textarea
                    rows={2}
                    required
                    maxLength={500}
                    disabled={busy}
                    placeholder="Why are you correcting this payment?"
                    value={advanceForm.reason}
                    className={INPUT}
                    onChange={(e) =>
                      setAdvanceForm((prev) => ({
                        ...prev,
                        reason: e.target.value,
                      }))
                    }
                  />
                </div>
              )}

              {/* ADVANCE CALCULATION */}

              <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">

                <div className="flex justify-between text-sm">

                  <span>
                    Previous Advance
                  </span>

                  <strong>

                    {formatMoney(
                      advanceRecord.advanceAmount
                    )}

                  </strong>

                </div>

                <div className="flex justify-between text-sm">

                  <span>
                    {editingAdvance ? "Updated Transaction" : "New Advance"}
                  </span>

                  <strong className="text-orange-600">

                    {formatMoney(
                      advanceForm.amount
                    )}

                  </strong>

                </div>

                {editingAdvance && (
                  <div className="flex justify-between text-sm">
                    <span>Old Transaction (Replaced)</span>
                    <strong className="text-red-600">
                      −{formatMoney(oldAdvancePaise / 100)}
                    </strong>
                  </div>
                )}

                <div className="flex justify-between border-t pt-3 text-sm font-bold dark:border-slate-700">

                  <span>
                    Total Advance
                  </span>

                  <span className="text-orange-600">

                    {formatMoney(nextAdvancePaise / 100)}

                  </span>

                </div>

                <div className="flex justify-between text-sm font-bold">

                  <span>
                    Remaining Payment
                  </span>

                  <span className="text-blue-600">

                    {advanceRecord.paymentPending ||
                    !advanceRecord.wageConfigured
                      ? "Pending"
                      : formatMoney(nextBalancePaise / 100)}

                  </span>

                </div>

              </div>

              <div className="flex justify-end gap-3">

                <button
                  type="button"
                  disabled={busy}
                  onClick={closeAdvanceModal}
                  className={`${BUTTON} bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-white`}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className={`${BUTTON} bg-emerald-600 text-white hover:bg-emerald-700`}
                >

                  {busy
                    ? "Saving..."
                    : editingAdvance
                      ? "Update Advance"
                      : "Save Advance"}

                </button>

              </div>

            </form>

          </div>

        </div>
      )}

    </div>
  );
}