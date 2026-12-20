import React, {
  useEffect,
  useState,
} from "react";

import { createPortal } from "react-dom";

// =====================================================
// NOTIFICATION DURATION
// =====================================================

const DURATION = 5000;

// =====================================================
// NOTIFICATION CONFIGURATION
// =====================================================

const themes = {
  success: {
    icon: "✓",

    iconClass:
      "bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400",

    titleClass:
      "text-emerald-600 dark:text-emerald-400",

    borderClass:
      "border-emerald-200 dark:border-emerald-800",

    progressClass:
      "bg-emerald-500",
  },

  warning: {
    icon: "!",

    iconClass:
      "bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-400",

    titleClass:
      "text-amber-600 dark:text-amber-400",

    borderClass:
      "border-amber-200 dark:border-amber-800",

    progressClass:
      "bg-amber-500",
  },

  error: {
    icon: "✕",

    iconClass:
      "bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-400",

    titleClass:
      "text-red-600 dark:text-red-400",

    borderClass:
      "border-red-200 dark:border-red-800",

    progressClass:
      "bg-red-500",
  },

  info: {
    icon: "i",

    iconClass:
      "bg-blue-100 text-blue-600 dark:bg-blue-950 dark:text-blue-400",

    titleClass:
      "text-blue-600 dark:text-blue-400",

    borderClass:
      "border-blue-200 dark:border-blue-800",

    progressClass:
      "bg-blue-500",
  },
};

// =====================================================
// GET NOTIFICATION DETAILS
// =====================================================

const getNotificationDetails = (
  message,
  error
) => {
  if (error) {
    const text =
      String(error).toLowerCase();

    // FACE NOT RECOGNIZED

    if (
      text.includes("face not recognized")
    ) {
      return {
        type: "error",

        title: "Face Not Recognized",

        description: error,
      };
    }

    // UNCERTAIN FACE

    if (
      text.includes("face match is uncertain")
    ) {
      return {
        type: "warning",

        title: "Face Verification Required",

        description: error,
      };
    }

    // CAMERA ERROR

    if (
      text.includes("camera")
    ) {
      return {
        type: "error",

        title: "Camera Error",

        description: error,
      };
    }

    // GENERAL ERROR

    return {
      type: "error",

      title: "Something Went Wrong",

      description: error,
    };
  }

  if (!message) {
    return null;
  }

  const text =
    String(message).toLowerCase();

  // ATTENDANCE ALREADY COMPLETED

  if (
    text.includes("already complete")
  ) {
    return {
      type: "warning",

      title: "Attendance Already Completed",

      description: message,
    };
  }

  // DUPLICATE PUNCH

  if (
    text.includes("already recorded") ||
    text.includes("already exists") ||
    text.includes("already registered") ||
    text.includes("please wait")
  ) {
    return {
      type: "warning",

      title: "Already Recorded",

      description: message,
    };
  }

  // PUNCH IN SUCCESS

  if (
    text.includes("punch in successful")
  ) {
    return {
      type: "success",

      title: "Punch In Successful!",

      description: message,
    };
  }

  // PUNCH OUT SUCCESS

  if (
    text.includes("punch out successful")
  ) {
    return {
      type: "success",

      title: "Punch Out Successful!",

      description: message,
    };
  }

  // EMPLOYEE REGISTRATION

  if (
    text.includes("employee registered")
  ) {
    return {
      type: "success",

      title: "Employee Registered",

      description: message,
    };
  }

  // FACE CAPTURE

  if (
    text.includes("face captured")
  ) {
    return {
      type: "success",

      title: "Face Captured Successfully",

      description: message,
    };
  }

  // ADVANCE PAYMENT ADDED

  if (
    text.includes("advance payment added")
  ) {
    return {
      type: "success",

      title: "Advance Payment Saved",

      description: message,
    };
  }

  // ADVANCE PAYMENT UPDATED

  if (
    text.includes("advance payment updated")
  ) {
    return {
      type: "success",

      title: "Advance Payment Updated",

      description: message,
    };
  }

  // DAILY PAYMENT UPDATED

  if (
    text.includes("daily payment updated")
  ) {
    return {
      type: "success",

      title: "Daily Payment Updated",

      description: message,
    };
  }

  // ATTENDANCE UPDATED

  if (
    text.includes("attendance updated")
  ) {
    return {
      type: "success",

      title: "Attendance Updated",

      description: message,
    };
  }

  // ABSENT OR LEAVE

  if (
    text.includes("marked as") ||
    text.includes("is marked")
  ) {
    return {
      type: text.includes("is marked")
        ? "warning"
        : "info",

      title: "Attendance Status",

      description: message,
    };
  }

  // REMOVE FACE DATA

  if (
    text.includes("face data removed")
  ) {
    return {
      type: "info",

      title: "Face Data Removed",

      description: message,
    };
  }

  // GENERAL SUCCESS MESSAGE

  if (
    text.includes("success") ||
    text.includes("saved") ||
    text.includes("updated")
  ) {
    return {
      type: "success",

      title: "Success!",

      description: message,
    };
  }

  // GENERAL INFORMATION

  return {
    type: "info",

    title: "Notification",

    description: message,
  };
};

// =====================================================
// NOTIFICATION COMPONENT
// =====================================================

export default function AttendanceNotification({
  message,
  error,
  onClose,
}) {
  const [
    notification,
    setNotification,
  ] = useState(null);

  const [
    visible,
    setVisible,
  ] = useState(false);

  const [
    notificationKey,
    setNotificationKey,
  ] = useState(0);

  // ===================================================
  // SHOW NEW NOTIFICATION
  // ===================================================

  useEffect(() => {
    if (
      !message &&
      !error
    ) {
      setNotification(null);

      setVisible(false);

      return;
    }

    const details =
      getNotificationDetails(
        message,
        error
      );

    if (!details) {
      return;
    }

    setNotification(details);

    setNotificationKey(
      (prev) => prev + 1
    );

    setVisible(true);
  }, [
    message,
    error,
  ]);

  // ===================================================
  // AUTO CLOSE NOTIFICATION
  // ===================================================

  useEffect(() => {
    if (
      !notification ||
      !visible
    ) {
      return;
    }

    const timer = setTimeout(() => {
      setVisible(false);
    }, DURATION);

    return () => {
      clearTimeout(timer);
    };
  }, [
    notificationKey,
    notification,
    visible,
  ]);

  // ===================================================
  // CLEAR AFTER EXIT ANIMATION
  // ===================================================

  useEffect(() => {
    if (
      visible ||
      !notification
    ) {
      return;
    }

    const timer = setTimeout(() => {
      setNotification(null);

      onClose?.();
    }, 250);

    return () => {
      clearTimeout(timer);
    };
  }, [
    visible,
    notification,
    onClose,
  ]);

  // ===================================================
  // ESCAPE KEY CLOSE
  // ===================================================

  useEffect(() => {
    if (!visible) return;

    const handleKey = (event) => {
      if (
        event.key === "Escape"
      ) {
        setVisible(false);
      }
    };

    window.addEventListener(
      "keydown",
      handleKey
    );

    return () => {
      window.removeEventListener(
        "keydown",
        handleKey
      );
    };
  }, [visible]);

  if (
    !notification ||
    typeof document === "undefined"
  ) {
    return null;
  }

  const theme =
    themes[notification.type] ||
    themes.info;

  // ===================================================
  // POPUP UI
  // ===================================================

  return createPortal(
    <>

      {/* ==============================================
          NOTIFICATION ANIMATIONS
      ============================================== */}

      <style>
        {`
          @keyframes attendancePopupEnter {
            from {
              opacity: 0;
              transform: translateY(-25px) scale(0.94);
            }

            to {
              opacity: 1;
              transform: translateY(0) scale(1);
            }
          }

          @keyframes attendancePopupExit {
            from {
              opacity: 1;
              transform: translateY(0) scale(1);
            }

            to {
              opacity: 0;
              transform: translateY(-15px) scale(0.96);
            }
          }

          @keyframes attendanceProgress {
            from {
              width: 100%;
            }

            to {
              width: 0%;
            }
          }

          @keyframes attendanceIconEnter {
            0% {
              transform: scale(0.4);
              opacity: 0;
            }

            65% {
              transform: scale(1.12);
              opacity: 1;
            }

            100% {
              transform: scale(1);
              opacity: 1;
            }
          }

          @media (prefers-reduced-motion: reduce) {
            .attendance-popup,
            .attendance-notification-icon,
            .attendance-notification-progress {
              animation: none !important;
            }
          }
        `}
      </style>

      {/* ==============================================
          NOTIFICATION CONTAINER
      ============================================== */}

      <div className="pointer-events-none fixed inset-x-0 top-5 z-[9999] flex justify-center px-4 sm:top-8">

        <div
          key={notificationKey}
          role={
            notification.type === "error" ||
            notification.type === "warning"
              ? "alert"
              : "status"
          }
          aria-atomic="true"
          className={`attendance-popup pointer-events-auto relative w-full max-w-[520px] overflow-hidden rounded-2xl border bg-white shadow-[0_20px_60px_rgba(0,0,0,0.2)] dark:bg-slate-900 ${theme.borderClass}`}
          style={{
            animation: visible
              ? "attendancePopupEnter 0.35s ease-out forwards"
              : "attendancePopupExit 0.25s ease-in forwards",
          }}
        >

          {/* MAIN CONTENT */}

          <div className="flex items-start gap-4 p-5 sm:p-6">

            {/* ANIMATED ICON */}

            <div
              className={`attendance-notification-icon flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-3xl font-black ${theme.iconClass}`}
              style={{
                animation:
                  "attendanceIconEnter 0.4s ease-out",
              }}
            >

              {theme.icon}

            </div>

            {/* NOTIFICATION CONTENT */}

            <div className="min-w-0 flex-1 pr-4">

              <h3 className={`text-lg font-black sm:text-xl ${theme.titleClass}`}>

                {notification.title}

              </h3>

              <p className="mt-2 break-words text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">

                {notification.description}

              </p>

              <p className="mt-3 text-xs font-medium text-slate-400">

                Vraj Creation Attendance

              </p>

            </div>

            {/* CLOSE BUTTON */}

            <button
              type="button"
              aria-label="Close notification"
              onClick={() =>
                setVisible(false)
              }
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-slate-400 transition hover:bg-slate-100 hover:text-red-500 dark:hover:bg-slate-800"
            >
              ✕
            </button>

          </div>

          {/* ==========================================
              AUTO CLOSE PROGRESS BAR
          ========================================== */}

          <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">

            <div
              key={`progress-${notificationKey}`}
              className={`attendance-notification-progress h-full ${theme.progressClass}`}
              style={{
                animation:
                  `attendanceProgress ${DURATION}ms linear forwards`,
              }}
            />

          </div>

        </div>

      </div>

    </>,

    document.body
  );
}