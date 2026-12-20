const Bill = require("../models/Bill");

// =====================================================
// INVOICE TYPES
// =====================================================

const INVOICE_TYPES = [
  "GST Invoice",
  "Non-GST Invoice",
  "Without GST",
];

const isValidInvoiceType = (type) => {
  return INVOICE_TYPES.includes(type);
};

// =====================================================
// GET CURRENT YEAR
// =====================================================

const getCurrentYear = () => {
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
};

// =====================================================
// FORMAT BILL NUMBER
// =====================================================

const formatBillNumber = (year, number) => {
  return `VRAJ-${year}-${String(number).padStart(
    3,
    "0"
  )}`;
};

// =====================================================
// BILL SERIES COUNTER COLLECTION
// =====================================================

const getCounterCollection = () => {
  return Bill.db.collection(
    "bill_series_counters"
  );
};

const getCounterId = (invoiceType, year) => {
  return `${invoiceType}:${year}`;
};

// =====================================================
// VERIFY DATABASE INDEX
// =====================================================

const verifyBillIndex = async () => {
  const indexes =
    await Bill.db.collection("bills").indexes();

  const hasCompoundIndex = indexes.some(
    (index) =>
      index.unique &&
      Object.keys(index.key).length === 2 &&
      index.key.invoiceType === 1 &&
      index.key.billNumber === 1
  );

  const hasOldIndex = indexes.some(
    (index) =>
      index.unique &&
      Object.keys(index.key).length === 1 &&
      index.key.billNumber === 1
  );

  if (!hasCompoundIndex || hasOldIndex) {
    const error = new Error(
      "Bill series index migration is required."
    );

    error.code = "BILL_INDEX_MIGRATION_REQUIRED";

    throw error;
  }
};

// =====================================================
// GET HIGHEST EXISTING BILL NUMBER
// =====================================================

const getHighestBillNumber = async (
  invoiceType,
  year
) => {
  const prefix = `VRAJ-${year}-`;

  const bills = await Bill.find({
    invoiceType,

    billNumber: {
      $regex: `^${prefix}[0-9]+$`,
    },
  })
    .select("billNumber")
    .lean();

  let maxNumber = 0;

  for (const bill of bills) {
    const billNumber = String(
      bill.billNumber || ""
    );

    const sequence = Number(
      billNumber.slice(prefix.length)
    );

    if (
      Number.isSafeInteger(sequence) &&
      sequence > maxNumber
    ) {
      maxNumber = sequence;
    }
  }

  return maxNumber;
};

// =====================================================
// UPDATE COUNTER MAXIMUM
// =====================================================

const updateCounterMaximum = async (
  invoiceType,
  year,
  sequence
) => {
  const counters = getCounterCollection();

  const filter = {
    _id: getCounterId(invoiceType, year),
  };

  try {
    await counters.updateOne(
      filter,
      {
        $max: {
          sequence,
        },
      },
      {
        upsert: true,
      }
    );
  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    await counters.updateOne(
      filter,
      {
        $max: {
          sequence,
        },
      }
    );
  }
};

// =====================================================
// REMEMBER EXISTING BILL NUMBER
// PREVENT NUMBER REUSE AFTER DELETE
// =====================================================

const rememberBillNumber = async (
  invoiceType,
  billNumber
) => {
  const match = String(
    billNumber || ""
  ).match(/^VRAJ-(\d{4})-(\d+)$/);

  if (!match) {
    return;
  }

  const year = match[1];

  const number = Number(match[2]);

  if (
    !Number.isSafeInteger(number) ||
    number <= 0
  ) {
    return;
  }

  await updateCounterMaximum(
    invoiceType,
    year,
    number
  );
};

// =====================================================
// PREVIEW NEXT BILL NUMBER
// =====================================================

const previewNextBillNumber = async (
  invoiceType
) => {
  await verifyBillIndex();

  const year = getCurrentYear();

  const highestNumber =
    await getHighestBillNumber(
      invoiceType,
      year
    );

  const counter =
    await getCounterCollection().findOne({
      _id: getCounterId(invoiceType, year),
    });

  const nextNumber =
    Math.max(
      highestNumber,
      counter?.sequence || 0
    ) + 1;

  return formatBillNumber(
    year,
    nextNumber
  );
};

// =====================================================
// GENERATE UNIQUE BILL NUMBER
// =====================================================

const reserveNextBillNumber = async (
  invoiceType
) => {
  await verifyBillIndex();

  const year = getCurrentYear();

  const highestNumber =
    await getHighestBillNumber(
      invoiceType,
      year
    );

  await updateCounterMaximum(
    invoiceType,
    year,
    highestNumber
  );

  const counter =
    await getCounterCollection().findOneAndUpdate(
      {
        _id: getCounterId(
          invoiceType,
          year
        ),
      },
      {
        $inc: {
          sequence: 1,
        },
      },
      {
        returnDocument: "after",
        includeResultMetadata: false,
      }
    );

  return formatBillNumber(
    year,
    counter.sequence
  );
};

// =====================================================
// GET NEXT BILL NUMBER API
// =====================================================

const getNextBillNumber = async (
  req,
  res
) => {
  try {
    const invoiceType = String(
      req.query.invoiceType ||
      "GST Invoice"
    ).trim();

    if (!isValidInvoiceType(invoiceType)) {
      return res.status(400).json({
        success: false,
        message: "Invalid invoice type.",
      });
    }

    const billNumber =
      await previewNextBillNumber(
        invoiceType
      );

    return res.status(200).json({
      success: true,
      invoiceType,
      billNumber,
    });
  } catch (error) {
    console.error(
      "GET NEXT BILL NUMBER ERROR:",
      error
    );

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// =====================================================
// CUSTOMER DETAILS HELPER
// =====================================================

const prepareCustomer = (
  data,
  existingBill = {}
) => {
  const customer = data.customer || {};

  const finalCustomerName =
    customer.name ??
    data.customerName ??
    existingBill.customerName ??
    "";

  const finalCustomerEmail =
    customer.email ??
    data.customerEmail ??
    existingBill.customerEmail ??
    "";

  const finalCustomerPhone =
    customer.phone ??
    data.customerPhone ??
    existingBill.customerPhone ??
    "";

  const finalCustomerGstin =
    customer.gstin ??
    data.customerGSTIN ??
    data.customerGst ??
    existingBill.customerGSTIN ??
    existingBill.customerGst ??
    "";

  const finalBillingAddress =
    customer.billingAddress ??
    customer.address ??
    data.customerBillingAddress ??
    data.billingAddress ??
    data.customerAddress ??
    existingBill.customerBillingAddress ??
    existingBill.billingAddress ??
    existingBill.customerAddress ??
    "";

  const finalShippingAddress =
    customer.shippingAddress ??
    data.customerShippingAddress ??
    data.shippingAddress ??
    existingBill.customerShippingAddress ??
    existingBill.shippingAddress ??
    finalBillingAddress;

  const finalCity =
    customer.city ??
    data.customerCity ??
    data.city ??
    existingBill.customerCity ??
    existingBill.city ??
    "";

  const finalState =
    customer.state ??
    data.customerState ??
    data.state ??
    existingBill.customerState ??
    existingBill.state ??
    "";

  const finalStateCode =
    customer.stateCode ??
    data.customerStateCode ??
    data.stateCode ??
    existingBill.customerStateCode ??
    existingBill.stateCode ??
    "";

  const finalPincode =
    customer.pincode ??
    data.customerPincode ??
    data.pincode ??
    existingBill.customerPincode ??
    existingBill.pincode ??
    "";

  let finalPlaceOfSupply =
    data.placeOfSupply ??
    existingBill.placeOfSupply ??
    "";

  if (!finalPlaceOfSupply && finalState) {
    finalPlaceOfSupply = finalStateCode
      ? `${finalState} (${finalStateCode})`
      : finalState;
  }

  return {
    customerName: finalCustomerName,

    customerEmail: finalCustomerEmail,

    customerPhone: finalCustomerPhone,

    customerGst: finalCustomerGstin,

    customerGSTIN: finalCustomerGstin,

    // ===============================================
    // CUSTOMER OBJECT
    // ===============================================

    customer: {
      name: finalCustomerName,

      email: finalCustomerEmail,

      phone: finalCustomerPhone,

      gstin: finalCustomerGstin,

      billingAddress: finalBillingAddress,

      shippingAddress: finalShippingAddress,

      city: finalCity,

      state: finalState,

      stateCode: finalStateCode,

      pincode: finalPincode,
    },

    // ===============================================
    // ADDRESS COMPATIBILITY FIELDS
    // ===============================================

    customerAddress: finalBillingAddress,

    customerBillingAddress:
      finalBillingAddress,

    billingAddress: finalBillingAddress,

    customerShippingAddress:
      finalShippingAddress,

    shippingAddress: finalShippingAddress,

    // ===============================================
    // LOCATION
    // ===============================================

    customerCity: finalCity,

    city: finalCity,

    customerState: finalState,

    state: finalState,

    customerStateCode: finalStateCode,

    stateCode: finalStateCode,

    customerPincode: finalPincode,

    pincode: finalPincode,

    // ===============================================
    // PLACE OF SUPPLY
    // ===============================================

    placeOfSupply: finalPlaceOfSupply,

    placeOfSupplyState:
      data.placeOfSupplyState ??
      existingBill.placeOfSupplyState ??
      finalState,

    placeOfSupplyStateCode:
      data.placeOfSupplyStateCode ??
      existingBill.placeOfSupplyStateCode ??
      finalStateCode,
  };
};

// =====================================================
// BILL CALCULATION HELPER
// =====================================================

const calculateBill = (
  items,
  invoiceType
) => {
  let subTotal = 0;

  let totalTax = 0;

  // =================================================
  // GST RATE
  // GST Invoice     = 5%
  // Non-GST Invoice = 0%
  // Without GST     = 0%
  // =================================================

  const gstRate =
    invoiceType === "GST Invoice"
      ? 5
      : 0;

  const formattedItems = items.map(
    (item) => {
      const quantity = Math.max(
        Number(item.quantity) || 0,
        0
      );

      const price = Math.max(
        Number(item.price) || 0,
        0
      );

      const taxableAmount =
        quantity * price;

      const taxAmount =
        (taxableAmount * gstRate) / 100;

      const totalAmount =
        taxableAmount + taxAmount;

      subTotal += taxableAmount;

      totalTax += taxAmount;

      return {
        productId:
          item.productId ||
          item.productID ||
          item.id ||
          "",

        productName:
          item.productName ||
          item.name ||
          "",

        hsnCode:
          item.hsnCode ||
          item.hsn ||
          "7326",

        quantity,

        price,

        gstRate,

        taxableAmount: Number(
          taxableAmount.toFixed(2)
        ),

        taxAmount: Number(
          taxAmount.toFixed(2)
        ),

        totalAmount: Number(
          totalAmount.toFixed(2)
        ),
      };
    }
  );

  subTotal = Number(
    subTotal.toFixed(2)
  );

  totalTax = Number(
    totalTax.toFixed(2)
  );

  const grandTotal = Number(
    (subTotal + totalTax).toFixed(2)
  );

  return {
    items: formattedItems,

    subTotal,

    totalTax,

    grandTotal,

    summary: {
      subTotal,

      totalTax,

      grandTotal,

      totalAmountBeforeTax: subTotal,

      totalAmountAfterTax: grandTotal,
    },
  };
};

// =====================================================
// GENERATE BILL
// =====================================================

const generateBill = async (
  req,
  res
) => {
  try {
    const data = req.body;

    const invoiceType = String(
      data.invoiceType ||
      "GST Invoice"
    ).trim();

    // =================================================
    // VALIDATE INVOICE TYPE
    // =================================================

    if (!isValidInvoiceType(invoiceType)) {
      return res.status(400).json({
        success: false,

        message:
          "Invalid invoice type.",
      });
    }

    // =================================================
    // VALIDATE ITEMS
    // =================================================

    if (
      !Array.isArray(data.items) ||
      data.items.length === 0
    ) {
      return res.status(400).json({
        success: false,

        message:
          "At least one item is required.",
      });
    }

    // =================================================
    // CUSTOMER DETAILS
    // =================================================

    const customerDetails =
      prepareCustomer(data);

    // =================================================
    // BILL CALCULATIONS
    // =================================================

    const billDetails = calculateBill(
      data.items,
      invoiceType
    );

    // =================================================
    // CREATE BILL WITH DUPLICATE PROTECTION
    // =================================================

    let newBill = null;

    for (
      let attempt = 0;
      attempt < 5;
      attempt++
    ) {
      try {
        const billNumber =
          await reserveNextBillNumber(
            invoiceType
          );

        newBill = await Bill.create({
          billNumber,

          invoiceType,

          ...customerDetails,

          ...billDetails,

          paymentStatus:
            data.paymentStatus ||
            "Pending",

          createdBy:
            req.user._id,
        });

        break;
      } catch (error) {
        if (
          error.code === 11000 &&
          error.keyPattern?.billNumber
        ) {
          console.log(
            "Duplicate number detected. Retrying..."
          );

          continue;
        }

        throw error;
      }
    }

    // =================================================
    // FAILED TO GENERATE BILL
    // =================================================

    if (!newBill) {
      return res.status(409).json({
        success: false,

        message:
          "Unable to generate unique bill number. Please try again.",
      });
    }

    // =================================================
    // SUCCESS RESPONSE
    // =================================================

    return res.status(201).json({
      success: true,

      message:
        "Bill generated successfully!",

      bill: newBill,
    });
  } catch (error) {
    console.error(
      "GENERATE BILL ERROR:",
      error
    );

    if (
      error.code ===
      "BILL_INDEX_MIGRATION_REQUIRED"
    ) {
      return res.status(503).json({
        success: false,

        message: error.message,
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,

        message:
          "Duplicate invoice number detected.",
      });
    }

    if (
      error.name === "ValidationError"
    ) {
      return res.status(400).json({
        success: false,

        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,

      message:
        "Failed to generate bill",

      error: error.message,
    });
  }
};

// =====================================================
// GET ALL BILLS
// =====================================================

const getAllBills = async (
  req,
  res
) => {
  try {
    const filter = {};

    // =================================================
    // OPTIONAL INVOICE TYPE FILTER
    // =================================================

    if (
      req.query.invoiceType &&
      req.query.invoiceType !== "All"
    ) {
      if (
        !isValidInvoiceType(
          req.query.invoiceType
        )
      ) {
        return res.status(400).json({
          success: false,

          message:
            "Invalid invoice type.",
        });
      }

      filter.invoiceType =
        req.query.invoiceType;
    }

    const bills = await Bill.find(
      filter
    ).sort({
      createdAt: -1,
    });

    return res.status(200).json({
      success: true,

      count: bills.length,

      bills,
    });
  } catch (error) {
    console.error(
      "GET ALL BILLS ERROR:",
      error
    );

    return res.status(500).json({
      success: false,

      message:
        "Failed to fetch bills",

      error: error.message,
    });
  }
};

// =====================================================
// GET BILL BY ID
// =====================================================

const getBillById = async (
  req,
  res
) => {
  try {
    const bill = await Bill.findById(
      req.params.id
    );

    if (!bill) {
      return res.status(404).json({
        success: false,

        message:
          "Bill not found.",
      });
    }

    return res.status(200).json({
      success: true,

      bill,
    });
  } catch (error) {
    console.error(
      "GET BILL BY ID ERROR:",
      error
    );

    return res.status(500).json({
      success: false,

      message:
        "Failed to fetch bill",

      error: error.message,
    });
  }
};

// =====================================================
// UPDATE BILL
// =====================================================

const updateBill = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const data = req.body;

    const bill = await Bill.findById(id);

    if (!bill) {
      return res.status(404).json({
        success: false,

        message:
          "Bill not found.",
      });
    }

    // =================================================
    // OLD AND NEW INVOICE TYPE
    // =================================================

    const oldInvoiceType =
      bill.invoiceType ||
      "GST Invoice";

    const invoiceType = String(
      data.invoiceType ??
      oldInvoiceType
    ).trim();

    if (!isValidInvoiceType(invoiceType)) {
      return res.status(400).json({
        success: false,

        message:
          "Invalid invoice type.",
      });
    }

    await verifyBillIndex();

    // =================================================
    // PRESERVE OLD SERIES COUNTER
    // =================================================

    await rememberBillNumber(
      oldInvoiceType,
      bill.billNumber
    );

    // =================================================
    // UPDATE BILL NUMBER
    // =================================================

    let requestedBillNumber = String(
      data.billNumber ??
      data.invoiceNumber ??
      data.invoiceNo ??
      bill.billNumber ??
      ""
    ).trim();

    // =================================================
    // IF INVOICE TYPE CHANGES, ASSIGN NEW SERIES NUMBER
    // =================================================

    if (invoiceType !== oldInvoiceType) {
      requestedBillNumber =
        await reserveNextBillNumber(
          invoiceType
        );
    }

    if (!requestedBillNumber) {
      return res.status(400).json({
        success: false,

        message:
          "Invoice Number is required.",
      });
    }

    // =================================================
    // CHECK DUPLICATE WITHIN SAME INVOICE TYPE
    // =================================================

    const duplicateBill = await Bill.exists({
      invoiceType,

      billNumber: requestedBillNumber,

      _id: {
        $ne: bill._id,
      },
    });

    if (duplicateBill) {
      return res.status(409).json({
        success: false,

        message:
          "This invoice number already exists for this invoice type.",
      });
    }

    // =================================================
    // UPDATE INVOICE DETAILS
    // =================================================

    bill.billNumber = requestedBillNumber;

    bill.invoiceType = invoiceType;

    await rememberBillNumber(
      invoiceType,
      requestedBillNumber
    );

    // =================================================
    // UPDATE CUSTOMER DETAILS
    // =================================================

    const customerDetails =
      prepareCustomer(
        data,
        bill
      );

    Object.assign(
      bill,
      customerDetails
    );

    // =================================================
    // UPDATE ITEMS AND GST
    // =================================================

    if (
      data.items !== undefined &&
      (
        !Array.isArray(data.items) ||
        data.items.length === 0
      )
    ) {
      return res.status(400).json({
        success: false,

        message:
          "At least one item is required.",
      });
    }

    if (
      Array.isArray(data.items) ||
      invoiceType !== oldInvoiceType
    ) {
      const items =
        data.items || bill.items;

      const billDetails =
        calculateBill(
          items,
          invoiceType
        );

      Object.assign(
        bill,
        billDetails
      );
    }

    // =================================================
    // UPDATE PAYMENT STATUS
    // =================================================

    if (data.paymentStatus) {
      bill.paymentStatus =
        data.paymentStatus;
    }

    // =================================================
    // SAVE UPDATED BILL
    // =================================================

    const updatedBill =
      await bill.save();

    return res.status(200).json({
      success: true,

      message:
        "Bill updated successfully!",

      bill: updatedBill,
    });
  } catch (error) {
    console.error(
      "UPDATE BILL ERROR:",
      error
    );

    if (
      error.code ===
      "BILL_INDEX_MIGRATION_REQUIRED"
    ) {
      return res.status(503).json({
        success: false,

        message: error.message,
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,

        message:
          "Invoice number already exists for this invoice type.",
      });
    }

    if (
      error.name === "ValidationError"
    ) {
      return res.status(400).json({
        success: false,

        message: error.message,
      });
    }

    return res.status(500).json({
      success: false,

      message:
        "Failed to update bill",

      error: error.message,
    });
  }
};

// =====================================================
// DELETE BILL
// =====================================================

const deleteBill = async (
  req,
  res
) => {
  try {
    const { id } = req.params;

    const bill = await Bill.findById(id);

    if (!bill) {
      return res.status(404).json({
        success: false,

        message:
          "Bill not found.",
      });
    }

    // =================================================
    // REMEMBER BILL NUMBER BEFORE DELETING
    // =================================================

    await rememberBillNumber(
      bill.invoiceType || "GST Invoice",
      bill.billNumber
    );

    // =================================================
    // DELETE FROM DATABASE
    // =================================================

    const deletedBill =
      await Bill.findByIdAndDelete(id);

    if (!deletedBill) {
      return res.status(404).json({
        success: false,

        message:
          "Bill not found.",
      });
    }

    return res.status(200).json({
      success: true,

      message:
        "Bill deleted successfully!",
    });
  } catch (error) {
    console.error(
      "DELETE BILL ERROR:",
      error
    );

    return res.status(500).json({
      success: false,

      message:
        "Failed to delete bill",

      error: error.message,
    });
  }
};

// =====================================================
// EXPORT ALL CONTROLLERS
// =====================================================

module.exports = {
  getNextBillNumber,
  generateBill,
  getAllBills,
  getBillById,
  updateBill,
  deleteBill,
};