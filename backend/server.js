
const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");
const compression = require("compression");
const rateLimit = require("express-rate-limit");
const mongoose = require("mongoose");

// =====================================================
// ENVIRONMENT CONFIGURATION
// =====================================================

dotenv.config();

const NODE_ENV =
  process.env.NODE_ENV || "development";

const IS_PRODUCTION =
  NODE_ENV === "production";

const PORT =
  process.env.PORT || 5000;

// =====================================================
// ENVIRONMENT VALIDATION
// =====================================================

if (!process.env.JWT_SECRET) {
  console.error(
    "====================================================="
  );

  console.error(
    "ERROR: JWT_SECRET is missing in .env"
  );

  console.error(
    "Please add a strong random JWT_SECRET."
  );

  console.error(
    "====================================================="
  );

  process.exit(1);
}

console.log(
  "JWT_SECRET:",
  "LOADED"
);

console.log(
  "DASHBOARD_BACKEND_URL:",
  process.env.DASHBOARD_BACKEND_URL
    ? "CONFIGURED"
    : "NOT CONFIGURED"
);

console.log(
  "INTERNAL_STOCK_SECRET:",
  process.env.INTERNAL_STOCK_SECRET
    ? "LOADED"
    : "MISSING"
);

// =====================================================
// DATABASE CONNECTION
// =====================================================

const connectDB =
  require("./config/db");

// =====================================================
// ATTENDANCE SCHEDULER
// =====================================================

const {
  startAttendanceScheduler,
  stopAttendanceScheduler,
} = require("./services/attendanceScheduler");

// =====================================================
// IMPORT ROUTES
// =====================================================

const authRoutes =
  require("./routes/authRoutes");

const userRoutes =
  require("./routes/userRoutes");

const productRoutes =
  require("./routes/productRoutes");

const publicProductRoutes =
  require("./routes/publicProductRoutes");

const purchaseRoutes =
  require("./routes/purchaseRoutes");

const saleRoutes =
  require("./routes/saleRoutes");

const otherExpenseRoutes =
  require("./routes/otherExpenseRoutes");

const billRoutes =
  require("./routes/billRoutes");

const internalStockRoutes =
  require("./routes/internalStockRoutes");

const internalProductRoutes =
  require("./routes/internalProductRoutes");

const orderRoutes =
  require("./routes/orderRoutes");

const orderPdfRoutes =
  require("./routes/orderPdfRoutes");

const attendanceRoutes =
  require("./routes/attendanceRoutes");

// =====================================================
// EXPRESS APPLICATION
// =====================================================

const app = express();

let server = null;
let isShuttingDown = false;

// =====================================================
// PRODUCTION CONFIGURATION
// =====================================================

if (IS_PRODUCTION) {
  app.set("trust proxy", 1);
}

app.disable("x-powered-by");

app.use(compression());

// =====================================================
// CORS CONFIGURATION
// =====================================================

const configuredOrigins =
  String(process.env.FRONTEND_URL || "")
    .split(",")
    .map((origin) =>
      origin.trim().replace(/\/$/, "")
    )
    .filter(Boolean);

const developmentOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
];

const allowedOrigins = [
  ...configuredOrigins,
  ...developmentOrigins,
];

const uniqueAllowedOrigins = [
  ...new Set(
    allowedOrigins
      .map((origin) =>
        String(origin)
          .trim()
          .replace(/\/$/, "")
      )
      .filter(Boolean)
  ),
];

console.log(
  "Allowed CORS Origins:",
  uniqueAllowedOrigins
);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin =
      String(origin)
        .trim()
        .replace(/\/$/, "");

    if (
      uniqueAllowedOrigins.includes(
        normalizedOrigin
      )
    ) {
      return callback(null, true);
    }

    console.warn(
      "CORS BLOCKED:",
      normalizedOrigin
    );

    return callback(
      new Error("CORS origin not allowed.")
    );
  },

  credentials: true,

  methods: [
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
  ],

  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Requested-With",
    "X-Internal-Secret",
  ],

  exposedHeaders: [
    "Content-Disposition",
  ],

  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));

// =====================================================
// REQUEST BODY CONFIGURATION
// =====================================================

app.use(
  express.json({
    limit: "2mb",
    strict: true,
  })
);

app.use(
  express.urlencoded({
    extended: false,
    limit: "2mb",
  })
);

// =====================================================
// RATE LIMITING
// =====================================================

const internalStockLimiter =
  rateLimit({
    windowMs: 60 * 1000,

    max: 120,

    message: {
      success: false,

      message:
        "Too many internal stock requests. Please try again later.",
    },

    standardHeaders: true,

    legacyHeaders: false,
  });

// =====================================================
// STATIC UPLOADS
// =====================================================

app.use(
  "/uploads",
  express.static(
    path.join(__dirname, "uploads"),
    {
      maxAge: "1d",
      index: false,
      dotfiles: "deny",
    }
  )
);

// =====================================================
// ROOT API
// =====================================================

app.get("/", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Vraj Creation Backend is running",
    environment: NODE_ENV,
    health: "/api/health",
  });
});

// =====================================================
// HEALTH CHECK
// =====================================================

app.get("/api/health", (req, res) => {
  const databaseConnected =
    mongoose.connection.readyState === 1;

  return res
    .status(databaseConnected ? 200 : 503)
    .json({
      success: databaseConnected,

      status: databaseConnected
        ? "OK"
        : "DATABASE_UNAVAILABLE",

      message: databaseConnected
        ? "Vraj Creation API is running"
        : "Database is unavailable",

      environment: NODE_ENV,

      database: databaseConnected
        ? "Connected"
        : "Disconnected",

      attendance: {
        shiftStart: "10:00 AM",
        shiftEnd: "06:00 PM",
        timezone: "Asia/Kolkata",
        autoPunchOutConfigured: true,
      },

      timestamp: new Date().toISOString(),
    });
});

// =====================================================
// AUTHENTICATION ROUTES
// =====================================================

app.use(
  "/api/auth",
  authRoutes
);

// =====================================================
// USER ROUTES
// =====================================================

app.use(
  "/api/users",
  userRoutes
);

// =====================================================
// BILL ROUTES
// =====================================================

app.use(
  "/api/bills",
  billRoutes
);

// =====================================================
// ATTENDANCE ROUTES
// =====================================================

app.use(
  "/api/attendance",
  attendanceRoutes
);

// =====================================================
// ORDER ROUTES
// =====================================================

app.use(
  "/api/orders",
  orderRoutes
);

// =====================================================
// INTERNAL STOCK ROUTES
// =====================================================

app.use(
  "/api/internal/stock",
  internalStockLimiter,
  internalStockRoutes
);

// =====================================================
// INTERNAL PRODUCT ROUTES
// =====================================================

app.use(
  "/api/internal/products",
  internalProductRoutes
);

// =====================================================
// ORDER PDF ROUTES
// =====================================================

app.use(
  "/api/order-pdf",
  orderPdfRoutes
);

// =====================================================
// PRODUCT ROUTES
// =====================================================

app.use(
  "/api/products",
  productRoutes
);

// =====================================================
// PUBLIC PRODUCT ROUTES
// =====================================================

app.use(
  "/api/public/products",
  publicProductRoutes
);

// =====================================================
// PURCHASE ROUTES
// =====================================================

app.use(
  "/api/purchases",
  purchaseRoutes
);

// =====================================================
// SALE ROUTES
// =====================================================

app.use(
  "/api/sales",
  saleRoutes
);

// =====================================================
// OTHER EXPENSE ROUTES
// =====================================================

app.use(
  "/api/other-expenses",
  otherExpenseRoutes
);

// =====================================================
// 404 ERROR HANDLER
// =====================================================

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: "API route not found",
  });
});

// =====================================================
// GLOBAL ERROR HANDLER
// =====================================================

app.use((err, req, res, next) => {
  console.error(
    "SERVER ERROR:",
    err
  );

  if (res.headersSent) {
    return next(err);
  }

  // CORS ERROR

  if (
    err.message ===
    "CORS origin not allowed."
  ) {
    return res.status(403).json({
      success: false,
      message: "Origin not allowed.",
    });
  }

  // PAYLOAD ERROR

  if (
    err.type ===
    "entity.too.large"
  ) {
    return res.status(413).json({
      success: false,
      message:
        "Request payload is too large.",
    });
  }

  // INVALID JSON

  if (
    err instanceof SyntaxError &&
    err.status === 400 &&
    "body" in err
  ) {
    return res.status(400).json({
      success: false,
      message:
        "Invalid JSON request.",
    });
  }

  // MULTER ERROR

  if (err.name === "MulterError") {
    return res.status(400).json({
      success: false,
      message: "File upload failed.",
    });
  }

  // MONGOOSE VALIDATION ERROR

  if (
    err.name === "ValidationError"
  ) {
    return res.status(400).json({
      success: false,
      message:
        "Invalid request data.",
    });
  }

  // MONGOOSE CAST ERROR

  if (err.name === "CastError") {
    return res.status(400).json({
      success: false,
      message:
        "Invalid request data.",
    });
  }

  // DUPLICATE RECORD ERROR

  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message:
        "A record with this information already exists.",
    });
  }

  // PRODUCTION ERROR

  if (IS_PRODUCTION) {
    return res.status(500).json({
      success: false,
      message:
        "Internal server error.",
    });
  }

  // DEVELOPMENT ERROR

  return res.status(500).json({
    success: false,
    message:
      "Internal server error.",
    error: err.message,
  });
});

// =====================================================
// DATABASE CONNECTION EVENTS
// =====================================================

mongoose.connection.on(
  "disconnected",
  () => {
    console.warn(
      "[DATABASE] MongoDB Disconnected"
    );

    stopAttendanceScheduler();
  }
);

mongoose.connection.on(
  "reconnected",
  () => {
    console.log(
      "[DATABASE] MongoDB Reconnected"
    );

    if (!isShuttingDown) {
      startAttendanceScheduler();
    }
  }
);

// =====================================================
// START SERVER
// =====================================================

const startServer = async () => {
  try {
    // CONNECT DATABASE FIRST

    await connectDB();

    // VERIFY DATABASE CONNECTION

    if (
      mongoose.connection.readyState !== 1
    ) {
      await mongoose.connection.asPromise();
    }

    if (
      mongoose.connection.readyState !== 1
    ) {
      throw new Error(
        "MongoDB connection is not ready."
      );
    }

    if (isShuttingDown) return;

    // ===============================================
    // START AUTOMATIC ATTENDANCE SCHEDULER
    // ===============================================

    startAttendanceScheduler();

    // ===============================================
    // START EXPRESS SERVER
    // ===============================================

    server = app.listen(
      PORT,
      "0.0.0.0",
      () => {
        console.log(
          "====================================================="
        );

        console.log(
          `Vraj Creation Backend running on port ${PORT}`
        );

        console.log(
          `Environment: ${NODE_ENV}`
        );

        console.log(
          `API Base: http://localhost:${PORT}/api`
        );

        console.log(
          `Health: http://localhost:${PORT}/api/health`
        );

        console.log(
          `Other Expenses: http://localhost:${PORT}/api/other-expenses`
        );

        console.log(
          "Internal Stock: /api/internal/stock"
        );

        console.log(
          "Internal Product Verification: /api/internal/products/verify"
        );

        console.log(
          "Attendance API: /api/attendance"
        );

        console.log(
          "Attendance Scheduler: ACTIVE"
        );

        console.log(
          "Working Hours: 10:00 AM - 06:00 PM"
        );

        console.log(
          "Automatic Punch Out: 06:00 PM IST"
        );

        console.log(
          "Attendance Timezone: Asia/Kolkata"
        );

        console.log(
          "Allowed CORS Origins:",
          uniqueAllowedOrigins.join(", ")
        );

        console.log(
          "JWT_SECRET: LOADED"
        );

        console.log(
          "====================================================="
        );
      }
    );

    server.on("error", (error) => {
      console.error(
        "[SERVER] Listen Error:",
        error.message
      );

      void shutdown("SERVER_ERROR", 1);
    });
  } catch (error) {
    console.error(
      "====================================================="
    );

    console.error(
      "SERVER STARTUP FAILED:"
    );

    console.error(error.message);

    console.error(
      "====================================================="
    );

    stopAttendanceScheduler();

    process.exit(1);
  }
};

// =====================================================
// GRACEFUL SHUTDOWN
// =====================================================

const shutdown = async (
  signal,
  exitCode = 0
) => {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(
    `[SERVER] ${signal} received`
  );

  console.log(
    "[SERVER] Shutting down..."
  );

  const forceShutdown = setTimeout(() => {
    console.error(
      "[SERVER] Forced shutdown"
    );

    process.exit(1);
  }, 10000);

  forceShutdown.unref();

  try {
    // STOP ATTENDANCE SCHEDULER

    stopAttendanceScheduler();

    console.log(
      "[ATTENDANCE] Scheduler stopped"
    );

    // CLOSE EXPRESS SERVER

    if (server) {
      await new Promise(
        (resolve, reject) => {
          server.close((error) => {
            if (error) {
              return reject(error);
            }

            resolve();
          });
        }
      );

      console.log(
        "[SERVER] HTTP server closed"
      );
    }

    // CLOSE MONGODB CONNECTION

    await mongoose.disconnect();

    console.log(
      "[DATABASE] MongoDB connection closed"
    );

    clearTimeout(forceShutdown);

    process.exit(exitCode);
  } catch (error) {
    console.error(
      "[SERVER] Shutdown Error:",
      error.message
    );

    clearTimeout(forceShutdown);

    process.exit(1);
  }
};

// =====================================================
// PROCESS SIGNALS
// =====================================================

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

// =====================================================
// START APPLICATION
// =====================================================

void startServer();
