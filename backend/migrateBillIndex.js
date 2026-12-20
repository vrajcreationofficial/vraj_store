require("dotenv").config();

const mongoose = require("mongoose");

// =====================================================
// VALID INVOICE TYPES
// =====================================================

const INVOICE_TYPES = [
  "GST Invoice",
  "Non-GST Invoice",
  "Without GST",
];

// =====================================================
// MIGRATE BILL INDEX
// =====================================================

const migrateBillIndex = async () => {
  try {
    if (!process.env.MONGO_URL) {
      throw new Error(
        "MONGO_URL is missing in .env"
      );
    }

    // =================================================
    // CONNECT DATABASE
    // =================================================

    await mongoose.connect(
      process.env.MONGO_URL,
      {
        autoIndex: false,
        autoCreate: false,
      }
    );

    const db = mongoose.connection.db;

    const bills = db.collection("bills");

    const counters = db.collection(
      "bill_series_counters"
    );

    console.log(
      "Connected Database:",
      db.databaseName
    );

    const totalBills =
      await bills.countDocuments();

    console.log(
      "Existing Bills:",
      totalBills
    );

    // =================================================
    // LEGACY INVOICE TYPE VALIDATION
    // =================================================

    const missingTypeFilter = {
      $or: [
        {
          invoiceType: {
            $exists: false,
          },
        },
        {
          invoiceType: null,
        },
        {
          invoiceType: "",
        },
      ],
    };

    const missingTypeCount =
      await bills.countDocuments(
        missingTypeFilter
      );

    const invalidTypeCount =
      await bills.countDocuments({
        $and: [
          {
            invoiceType: {
              $nin: INVOICE_TYPES,
            },
          },
          {
            $nor: missingTypeFilter.$or,
          },
        ],
      });

    if (invalidTypeCount > 0) {
      throw new Error(
        "Invalid invoice types found. Review records before migration."
      );
    }

    // =================================================
    // CHECK DUPLICATES
    // =================================================

    const duplicates = await bills
      .aggregate([
        {
          $project: {
            billNumber: 1,

            type: {
              $cond: [
                {
                  $in: [
                    {
                      $ifNull: [
                        "$invoiceType",
                        "",
                      ],
                    },
                    [""],
                  ],
                },

                "GST Invoice",

                "$invoiceType",
              ],
            },
          },
        },

        {
          $group: {
            _id: {
              invoiceType: "$type",

              billNumber: "$billNumber",
            },

            count: {
              $sum: 1,
            },
          },
        },

        {
          $match: {
            count: {
              $gt: 1,
            },
          },
        },

        {
          $limit: 1,
        },
      ])
      .toArray();

    if (duplicates.length > 0) {
      throw new Error(
        "Duplicate bill numbers found within the same invoice type."
      );
    }

    // =================================================
    // DATABASE CHECK ONLY
    // =================================================

    console.log(
      "Legacy Bills:",
      missingTypeCount
    );

    if (!process.argv.includes("--apply")) {
      console.log(
        "Database check successful."
      );

      console.log(
        "No database changes made."
      );

      console.log(
        "Run with --apply to complete migration."
      );

      return;
    }

    // =================================================
    // UPDATE LEGACY INVOICE TYPES
    // =================================================

    if (missingTypeCount > 0) {
      await bills.updateMany(
        missingTypeFilter,
        {
          $set: {
            invoiceType: "GST Invoice",
          },
        }
      );
    }

    // =================================================
    // CREATE NEW UNIQUE COMPOUND INDEX
    // =================================================

    await bills.createIndex(
      {
        invoiceType: 1,

        billNumber: 1,
      },
      {
        unique: true,

        name:
          "invoiceType_1_billNumber_1",
      }
    );

    console.log(
      "New invoice index created."
    );

    // =================================================
    // INITIALIZE EXISTING INVOICE SERIES
    // =================================================

    const series = new Map();

    for await (
      const bill of bills.find(
        {},
        {
          projection: {
            invoiceType: 1,
            billNumber: 1,
          },
        }
      )
    ) {
      const match = String(
        bill.billNumber || ""
      ).match(/^VRAJ-(\d{4})-(\d+)$/);

      if (!match) {
        continue;
      }

      const year = match[1];

      const sequence = Number(
        match[2]
      );

      if (
        !Number.isSafeInteger(sequence) ||
        sequence < 1
      ) {
        continue;
      }

      const key =
        `${bill.invoiceType}:${year}`;

      series.set(
        key,
        Math.max(
          series.get(key) || 0,
          sequence
        )
      );
    }

    for (
      const [key, sequence] of series
    ) {
      await counters.updateOne(
        {
          _id: key,
        },
        {
          $max: {
            sequence,
          },
        },
        {
          upsert: true,
        }
      );

      console.log(
        "Series initialized:",
        key,
        sequence
      );
    }

    // =================================================
    // REMOVE OLD GLOBAL UNIQUE INDEX
    // =================================================

    const indexes =
      await bills.indexes();

    for (const index of indexes) {
      const keys = Object.keys(
        index.key
      );

      if (
        index.unique &&
        keys.length === 1 &&
        index.key.billNumber === 1
      ) {
        await bills.dropIndex(
          index.name
        );

        console.log(
          "Old Index Removed:",
          index.name
        );
      }
    }

    // =================================================
    // SUCCESS
    // =================================================

    console.log(
      "======================================"
    );

    console.log(
      "INVOICE SERIES MIGRATION COMPLETED"
    );

    console.log(
      "GST Invoice: Independent Series"
    );

    console.log(
      "Non-GST Invoice: Independent Series"
    );

    console.log(
      "Without GST: Independent Series"
    );

    console.log(
      "Existing bill numbers preserved."
    );

    console.log(
      "======================================"
    );
  } catch (error) {
    console.error(
      "Migration Error:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

migrateBillIndex();