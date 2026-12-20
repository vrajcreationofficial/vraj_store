import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";

import api from "../services/api";

import logoImg from "../assets/logo.jpeg";

// =====================================================
// INVOICE TYPES
// =====================================================

const INVOICE_TYPES = [
  "GST Invoice",
  "Non-GST Invoice",
  "Without GST",
];

// =====================================================
// STATE CODES
// =====================================================

const STATE_CODES = {
  "01": "Jammu and Kashmir",
  "02": "Himachal Pradesh",
  "03": "Punjab",
  "04": "Chandigarh",
  "05": "Uttarakhand",
  "06": "Haryana",
  "07": "Delhi",
  "08": "Rajasthan",
  "09": "Uttar Pradesh",
  "10": "Bihar",
  "11": "Sikkim",
  "12": "Arunachal Pradesh",
  "13": "Nagaland",
  "14": "Manipur",
  "15": "Mizoram",
  "16": "Tripura",
  "17": "Meghalaya",
  "18": "Assam",
  "19": "West Bengal",
  "20": "Jharkhand",
  "21": "Odisha",
  "22": "Chhattisgarh",
  "23": "Madhya Pradesh",
  "24": "Gujarat",
  "25": "Daman and Diu",
  "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra",
  "28": "Andhra Pradesh",
  "29": "Karnataka",
  "30": "Goa",
  "31": "Lakshadweep",
  "32": "Kerala",
  "33": "Tamil Nadu",
  "34": "Puducherry",
  "35": "Andaman and Nicobar Islands",
  "36": "Telangana",
  "37": "Andhra Pradesh",
  "38": "Ladakh",
};

// =====================================================
// GET STATE CODE
// =====================================================

const getStateCodeByName = (name) => {
  const state = String(name || "")
    .trim()
    .toLowerCase();

  const result = Object.entries(
    STATE_CODES
  ).find(
    ([, value]) =>
      value.toLowerCase() === state
  );

  return result ? result[0] : "";
};

// =====================================================
// NUMBER TO WORDS
// =====================================================

const convertNumberToWords = (amount) => {
  const number = Number(amount);

  if (
    !Number.isFinite(number) ||
    number <= 0
  ) {
    return "Rupees Zero Only";
  }

  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];

  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  const toWords = (n) => {
    if (n === 0) return "";

    if (n < 20) {
      return ones[n];
    }

    if (n < 100) {
      return (
        tens[Math.floor(n / 10)] +
        (
          n % 10
            ? ` ${ones[n % 10]}`
            : ""
        )
      );
    }

    if (n < 1000) {
      return (
        `${ones[Math.floor(n / 100)]} Hundred` +
        (
          n % 100
            ? ` and ${toWords(n % 100)}`
            : ""
        )
      );
    }

    const units = [
      [10000000, "Crore"],
      [100000, "Lakh"],
      [1000, "Thousand"],
    ];

    for (const [value, label] of units) {
      if (n >= value) {
        return (
          `${toWords(Math.floor(n / value))} ${label}` +
          (
            n % value
              ? ` ${toWords(n % value)}`
              : ""
          )
        );
      }
    }

    return "";
  };

  const [rupees, paise] = number
    .toFixed(2)
    .split(".")
    .map(Number);

  return (
    `Rupees ${toWords(rupees) || "Zero"}` +
    (
      paise
        ? ` and ${toWords(paise)} Paise`
        : ""
    ) +
    " Only"
  );
};

// =====================================================
// FORMAT CURRENCY
// =====================================================

const formatCurrency = (value) => {
  return Number(
    value || 0
  ).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

// =====================================================
// DEFAULT BUSINESS INFORMATION
// =====================================================

const DEFAULT_BUSINESS = {
  name: "VRAJ CREATION",

  logo: logoImg,

  address: "Jodhpur, Rajasthan",

  cityState: "Jodhpur, Rajasthan",

  state: "Rajasthan",

  stateCode: "08",

  phone: "+91 8824968974",

  email: "vrajcreationofficial@gmail.com",

  gstin: "08AADPO3512A1ZB",

  pan: "AADPO3512A",

  bankName: "Union Bank of India",

  accountHolder: "VRAJ CREATION",

  accountNo: "401701010035985",

  ifsc: "UBIN0540170",

  branch: "Basni Jodhpur",

  upiId: "8824968974-3@ybl",

  terms:
    "1. Goods once sold will not be taken back.\n" +
    "2. All disputes subject to Jodhpur jurisdiction.\n" +
    "3. Payment should be made within the agreed terms.\n" +
    "4. Interest @24% p.a. will be charged on delayed payment.",

  signature: "",
};

// =====================================================
// DEFAULT CUSTOMER
// =====================================================

const DEFAULT_CUSTOMER = {
  name: "",
  phone: "",
  billingAddress: "",
  shippingAddress: "",
  city: "",
  state: "",
  stateCode: "",
  pincode: "",
  gstin: "",
};

// =====================================================
// CREATE EMPTY ITEM
// =====================================================

const createEmptyItem = (
  invoiceType = "GST Invoice"
) => ({
  id: `${Date.now()}-${Math.random()}`,

  productId: "",

  productName: "",

  hsnCode: "",

  quantity: 1,

  price: 0,

  gstRate:
    invoiceType === "GST Invoice"
      ? 5
      : 0,
});

// =====================================================
// LOAD SAVED DRAFT
// =====================================================

const getSavedDraft = () => {
  try {
    return JSON.parse(
      sessionStorage.getItem(
        "vraj_bill_draft"
      ) || "{}"
    );
  } catch {
    return {};
  }
};

// =====================================================
// LOAD BUSINESS SETTINGS
// =====================================================

const getBusinessSettings = () => {
  try {
    const saved = JSON.parse(
      localStorage.getItem(
        "vraj_business_settings"
      ) || "{}"
    );

    return {
      ...DEFAULT_BUSINESS,

      ...saved,

      logo:
        saved.logo &&
        !String(saved.logo).includes(
          "via.placeholder.com"
        )
          ? saved.logo
          : logoImg,
    };
  } catch {
    return DEFAULT_BUSINESS;
  }
};

// =====================================================
// REUSABLE STYLES
// =====================================================

const INPUT_STYLE =
  "w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800 outline-none focus:border-amber-500";

const CARD_STYLE =
  "print-card rounded-3xl border border-slate-300 bg-white p-6 shadow-sm";

const HEADING_STYLE =
  "mb-5 border-b border-slate-300 pb-3 text-sm font-black uppercase tracking-wider";

// =====================================================
// REUSABLE INPUT FIELD
// =====================================================

const InputField = ({
  label,
  className = "",
  inputClassName = "",
  children,
  multiline = false,
  ...props
}) => {
  return (
    <div className={className}>
      <label className="mb-1 block text-xs font-bold">
        {label}
      </label>

      {multiline ? (
        <textarea
          className={`${INPUT_STYLE} ${inputClassName}`}
          {...props}
        />
      ) : (
        <input
          className={`${INPUT_STYLE} ${inputClassName}`}
          {...props}
        />
      )}

      {children}
    </div>
  );
};

// =====================================================
// SUMMARY ROW
// =====================================================

const SummaryRow = ({
  label,
  value,
  bold = false,
}) => (
  <div
    className={`flex justify-between border-b py-2 text-sm ${
      bold ? "font-bold" : ""
    }`}
  >
    <span>{label}</span>

    <span>
      ₹{formatCurrency(value)}
    </span>
  </div>
);

// =====================================================
// MAIN CREATE BILL COMPONENT
// =====================================================

export default function CreateBill() {
  const navigate = useNavigate();

  const [draft] = useState(
    getSavedDraft
  );

  // ===================================================
  // BUSINESS INFORMATION
  // ===================================================

  const [
    businessInfo,
    setBusinessInfo,
  ] = useState(
    getBusinessSettings
  );

  // ===================================================
  // INVOICE TYPE
  // ===================================================

  const [
    invoiceType,
    setInvoiceType,
  ] = useState(
    INVOICE_TYPES.includes(
      draft.invoiceType
    )
      ? draft.invoiceType
      : "GST Invoice"
  );

  // ===================================================
  // INVOICE NUMBER
  // ===================================================

  const [
    invoiceNo,
    setInvoiceNo,
  ] = useState("");

  const [
    numberLoading,
    setNumberLoading,
  ] = useState(true);

  const [
    numberError,
    setNumberError,
  ] = useState("");

  const [
    refreshNumber,
    setRefreshNumber,
  ] = useState(0);

  // ===================================================
  // INVOICE DATE
  // ===================================================

  const [
    invoiceDate,
    setInvoiceDate,
  ] = useState(
    draft.invoiceDate ||
    new Date()
      .toISOString()
      .split("T")[0]
  );

  // ===================================================
  // PAN NUMBER
  // ===================================================

  const [
    panNumber,
    setPanNumber,
  ] = useState(
    draft.panNumber || ""
  );

  // ===================================================
  // CUSTOMER
  // ===================================================

  const [
    customer,
    setCustomer,
  ] = useState({
    ...DEFAULT_CUSTOMER,
    ...draft.customer,
  });

  // ===================================================
  // ITEMS
  // ===================================================

  const [items, setItems] = useState(
    Array.isArray(draft.items) &&
    draft.items.length
      ? draft.items.map((item) => ({
          ...createEmptyItem(
            invoiceType
          ),

          ...item,

          gstRate:
            invoiceType === "GST Invoice"
              ? 5
              : 0,
        }))
      : [
          createEmptyItem(
            invoiceType
          ),
        ]
  );

  // ===================================================
  // SHIPPING
  // ===================================================

  const [
    shippingCharges,
    setShippingCharges,
  ] = useState(
    draft.shippingCharges ?? 0
  );

  // ===================================================
  // UI STATES
  // ===================================================

  const [
    loading,
    setLoading,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState("");

  const [
    success,
    setSuccess,
  ] = useState("");

  const [
    pincodeLoading,
    setPincodeLoading,
  ] = useState(false);

  const [
    pincodeMessage,
    setPincodeMessage,
  ] = useState("");

  const pincodeRequestRef =
    useRef(null);

  const redirectRef =
    useRef(null);

  const savedRef =
    useRef(false);

  // ===================================================
  // AUTO FETCH NEXT INVOICE NUMBER
  // ===================================================

  useEffect(() => {
    let active = true;

    const fetchNextNumber = async () => {
      try {
        setInvoiceNo("");

        setNumberError("");

        setNumberLoading(true);

        const response = await api.get(
          "/bills/next-number",
          {
            params: {
              invoiceType,
            },
          }
        );

        if (!active) {
          return;
        }

        const billNumber =
          response.data?.billNumber;

        if (!billNumber) {
          throw new Error(
            "Bill number not received."
          );
        }

        setInvoiceNo(billNumber);
      } catch (err) {
        if (!active) {
          return;
        }

        console.error(
          "Invoice Number Error:",
          err
        );

        setNumberError(
          err.response?.data?.message ||
          err.message ||
          "Unable to load invoice number."
        );
      } finally {
        if (active) {
          setNumberLoading(false);
        }
      }
    };

    fetchNextNumber();

    return () => {
      active = false;
    };
  }, [
    invoiceType,
    refreshNumber,
  ]);

  // ===================================================
  // AUTO SAVE DRAFT
  // ===================================================

  useEffect(() => {
    if (savedRef.current) {
      return;
    }

    sessionStorage.setItem(
      "vraj_bill_draft",
      JSON.stringify({
        invoiceType,

        invoiceDate,

        panNumber,

        customer,

        items,

        shippingCharges,
      })
    );
  }, [
    invoiceType,
    invoiceDate,
    panNumber,
    customer,
    items,
    shippingCharges,
  ]);

  // ===================================================
  // CLEANUP
  // ===================================================

  useEffect(() => {
    return () => {
      pincodeRequestRef.current?.abort();

      clearTimeout(
        redirectRef.current
      );
    };
  }, []);

  // ===================================================
  // CUSTOMER CHANGE
  // ===================================================

  const handleCustomerChange = (
    field,
    value
  ) => {
    setCustomer((prev) => ({
      ...prev,

      [field]: value,
    }));
  };

  // ===================================================
  // STATE CHANGE
  // ===================================================

  const handleStateChange = (
    value
  ) => {
    setCustomer((prev) => ({
      ...prev,

      state: value,

      stateCode:
        getStateCodeByName(value),
    }));

    setPincodeMessage("");
  };

  // ===================================================
  // STATE CODE CHANGE
  // ===================================================

  const handleStateCodeChange = (
    value
  ) => {
    const code = String(value)
      .replace(/\D/g, "")
      .slice(0, 2);

    setCustomer((prev) => ({
      ...prev,

      stateCode: code,

      state:
        STATE_CODES[code] ||
        prev.state,
    }));
  };

  // ===================================================
  // PINCODE LOOKUP
  // ===================================================

  const fetchPincodeDetails = async (
    value
  ) => {
    const pincode = String(value)
      .replace(/\D/g, "")
      .slice(0, 6);

    pincodeRequestRef.current?.abort();

    handleCustomerChange(
      "pincode",
      pincode
    );

    setPincodeMessage("");

    setPincodeLoading(false);

    if (pincode.length !== 6) {
      return;
    }

    const controller =
      new AbortController();

    pincodeRequestRef.current =
      controller;

    try {
      setPincodeLoading(true);

      const response = await fetch(
        `https://api.postalpincode.in/pincode/${pincode}`,
        {
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        throw new Error(
          "Pincode service unavailable."
        );
      }

      const data =
        await response.json();

      const result = data?.[0];

      if (
        result?.Status !== "Success" ||
        !result.PostOffice?.length
      ) {
        setPincodeMessage(
          "Invalid pincode."
        );

        return;
      }

      const postOffice =
        result.PostOffice[0];

      const state =
        postOffice.State || "";

      const city =
        postOffice.District ||
        postOffice.Division ||
        postOffice.Block ||
        postOffice.Name ||
        "";

      setCustomer((prev) => ({
        ...prev,

        pincode,

        city: city || prev.city,

        state: state || prev.state,

        stateCode:
          getStateCodeByName(state) ||
          prev.stateCode,
      }));

      setPincodeMessage(
        `${city}, ${state}`
      );
    } catch (err) {
      if (
        err.name !== "AbortError"
      ) {
        setPincodeMessage(
          "Unable to fetch pincode details."
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setPincodeLoading(false);
      }
    }
  };

  // ===================================================
  // INVOICE TYPE CHANGE
  // ===================================================

  const handleInvoiceTypeChange = (
    value
  ) => {
    if (
      !INVOICE_TYPES.includes(value)
    ) {
      return;
    }

    if (value === invoiceType) {
      return;
    }

    setInvoiceNo("");

    setNumberLoading(true);

    setNumberError("");

    setInvoiceType(value);

    setItems((prev) =>
      prev.map((item) => ({
        ...item,

        gstRate:
          value === "GST Invoice"
            ? 5
            : 0,
      }))
    );
  };

  // ===================================================
  // ITEM CHANGE
  // ===================================================

  const handleItemChange = (
    id,
    field,
    value
  ) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,

              [field]: value,

              gstRate:
                invoiceType === "GST Invoice"
                  ? 5
                  : 0,
            }
          : item
      )
    );
  };

  // ===================================================
  // ADD ITEM
  // ===================================================

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,

      createEmptyItem(
        invoiceType
      ),
    ]);
  };

  // ===================================================
  // REMOVE ITEM
  // ===================================================

  const removeItemRow = (
    id
  ) => {
    setItems((prev) =>
      prev.length > 1
        ? prev.filter(
            (item) =>
              item.id !== id
          )
        : prev
    );
  };

  // ===================================================
  // GST CALCULATION
  // ===================================================

  const isGSTInvoice =
    invoiceType === "GST Invoice";

  const gstRate =
    isGSTInvoice ? 5 : 0;

  const calc = useMemo(() => {
    const rawCode = String(
      customer.stateCode || ""
    ).trim();

    const stateCode = rawCode
      ? rawCode.padStart(2, "0")
      : "";

    const stateName = String(
      customer.state || ""
    )
      .trim()
      .toLowerCase();

    const isInterstate =
      stateCode
        ? stateCode !== "08"
        : Boolean(
            stateName &&
            stateName !== "rajasthan"
          );

    const subtotal = items.reduce(
      (sum, item) => {
        const quantity =
          Number(item.quantity) || 0;

        const price =
          Number(item.price) || 0;

        return (
          sum +
          quantity * price
        );
      },
      0
    );

    const totalTaxable =
      subtotal;

    const totalGst =
      (totalTaxable * gstRate) /
      100;

    const cgst =
      isGSTInvoice &&
      !isInterstate
        ? totalGst / 2
        : 0;

    const sgst =
      isGSTInvoice &&
      !isInterstate
        ? totalGst / 2
        : 0;

    const igst =
      isGSTInvoice &&
      isInterstate
        ? totalGst
        : 0;

    const shipping =
      Number(shippingCharges) || 0;

    const beforeRoundOff =
      totalTaxable +
      totalGst +
      shipping;

    const grandTotal =
      Math.round(beforeRoundOff);

    const roundOff =
      grandTotal -
      beforeRoundOff;

    return {
      subtotal,

      totalTaxable,

      totalGst,

      cgst,

      sgst,

      igst,

      shipping,

      beforeRoundOff,

      roundOff,

      grandTotal,

      isInterstate,
    };
  }, [
    items,
    shippingCharges,
    gstRate,
    isGSTInvoice,
    customer.state,
    customer.stateCode,
  ]);

  // ===================================================
  // PLACE OF SUPPLY
  // ===================================================

  const placeOfSupply = useMemo(() => {
    const state = String(
      customer.state || ""
    ).trim();

    const code = String(
      customer.stateCode || ""
    ).trim();

    if (state && code) {
      return `${state} (${code})`;
    }

    return state ||
      STATE_CODES[code] ||
      "-";
  }, [
    customer.state,
    customer.stateCode,
  ]);

  const amountInWords =
    convertNumberToWords(
      calc.grandTotal
    );

  // ===================================================
  // SAVE AND GENERATE INVOICE
  // ===================================================

  const handleSaveInvoice = async (
    e
  ) => {
    e.preventDefault();

    if (
      loading ||
      savedRef.current
    ) {
      return;
    }

    setError("");

    setSuccess("");

    if (
      numberLoading ||
      !invoiceNo
    ) {
      setError(
        "Please load the invoice number first."
      );

      return;
    }

    // =================================================
    // CUSTOMER VALIDATION
    // =================================================

    if (!customer.name.trim()) {
      setError(
        "Please enter customer name."
      );

      return;
    }

    if (
      !customer.billingAddress.trim()
    ) {
      setError(
        "Please enter customer address."
      );

      return;
    }

    // =================================================
    // VALID ITEMS
    // =================================================

    const validItems = items
      .filter(
        (item) =>
          item.productName?.trim() ||
          item.productId ||
          Number(item.price) > 0
      )
      .map((item) => ({
        productId: String(
          item.productId || ""
        ).trim(),

        productName:
          item.productName?.trim() ||
          "Item",

        hsnCode:
          item.hsnCode?.trim() ||
          "7326",

        quantity:
          Number(item.quantity) || 1,

        price:
          Number(item.price) || 0,

        gstRate,
      }));

    if (!validItems.length) {
      setError(
        "Please add at least one product."
      );

      return;
    }

    if (
      validItems.some(
        (item) =>
          item.quantity < 1 ||
          item.price < 0 ||
          !Number.isFinite(
            item.quantity
          ) ||
          !Number.isFinite(
            item.price
          )
      )
    ) {
      setError(
        "Please enter valid quantity and price."
      );

      return;
    }

    // =================================================
    // NORMALIZE CUSTOMER
    // =================================================

    const cleanCustomer = {
      name: customer.name.trim(),

      phone: customer.phone.trim(),

      gstin: customer.gstin.trim(),

      panNumber:
        panNumber.trim().toUpperCase(),

      billingAddress:
        customer.billingAddress.trim(),

      shippingAddress:
        customer.shippingAddress.trim() ||
        customer.billingAddress.trim(),

      city: customer.city.trim(),

      state: customer.state.trim(),

      stateCode: String(
        customer.stateCode
      ).trim(),

      pincode: String(
        customer.pincode
      ).trim(),
    };

    // =================================================
    // BILL PAYLOAD
    // =================================================

    const payload = {
      invoiceNo,

      invoiceDate,

      invoiceType,

      panNumber:
        panNumber.toUpperCase().trim(),

      customer: cleanCustomer,

      customerName:
        cleanCustomer.name,

      customerPhone:
        cleanCustomer.phone,

      customerGst:
        cleanCustomer.gstin,

      customerGSTIN:
        cleanCustomer.gstin,

      customerAddress:
        cleanCustomer.billingAddress,

      customerBillingAddress:
        cleanCustomer.billingAddress,

      billingAddress:
        cleanCustomer.billingAddress,

      customerShippingAddress:
        cleanCustomer.shippingAddress,

      shippingAddress:
        cleanCustomer.shippingAddress,

      customerCity:
        cleanCustomer.city,

      city:
        cleanCustomer.city,

      customerState:
        cleanCustomer.state,

      state:
        cleanCustomer.state,

      customerStateCode:
        cleanCustomer.stateCode,

      stateCode:
        cleanCustomer.stateCode,

      customerPincode:
        cleanCustomer.pincode,

      pincode:
        cleanCustomer.pincode,

      placeOfSupply,

      placeOfSupplyState:
        cleanCustomer.state,

      placeOfSupplyStateCode:
        cleanCustomer.stateCode,

      items: validItems,

      summary: {
        subtotal:
          calc.subtotal,

        totalTaxable:
          calc.totalTaxable,

        totalAmountBeforeTax:
          calc.totalTaxable,

        totalGst:
          calc.totalGst,

        cgst:
          calc.cgst,

        sgst:
          calc.sgst,

        igst:
          calc.igst,

        shippingCharges:
          calc.shipping,

        roundOff:
          calc.roundOff,

        grandTotal:
          calc.grandTotal,

        totalAmountAfterTax:
          calc.grandTotal,

        amountInWords,
      },

      subTotal:
        calc.subtotal,

      totalTax:
        calc.totalGst,

      totalGst:
        calc.totalGst,

      cgst:
        calc.cgst,

      sgst:
        calc.sgst,

      igst:
        calc.igst,

      shippingCharges:
        calc.shipping,

      grandTotal:
        calc.grandTotal,

      totalAmountBeforeTax:
        calc.totalTaxable,

      totalAmountAfterTax:
        calc.grandTotal,

      roundOff:
        calc.roundOff,

      isInterstate:
        calc.isInterstate,
    };

    // =================================================
    // API REQUEST
    // =================================================

    try {
      setLoading(true);

      const response = await api.post(
        "/bills/generate",
        payload
      );

      const savedBill =
        response.data?.bill;

      savedRef.current = true;

      // ===============================================
      // USE ACTUAL SERVER GENERATED BILL NUMBER
      // ===============================================

      if (savedBill?.billNumber) {
        setInvoiceNo(
          savedBill.billNumber
        );
      }

      sessionStorage.removeItem(
        "vraj_bill_draft"
      );

      setSuccess(
        `Invoice generated successfully! Bill No: ${
          savedBill?.billNumber ||
          invoiceNo
        }`
      );

      // ===============================================
      // REDIRECT TO INVOICES
      // ===============================================
navigate("/invoices", {
  replace: true,
});
    } catch (err) {
      console.error(
        "Generate Bill Error:",
        err
      );

      setError(
        err.response?.data?.message ||
        err.message ||
        "Failed to generate invoice."
      );

      setRefreshNumber(
        (prev) => prev + 1
      );
    } finally {
      setLoading(false);
    }
  };

  // ===================================================
  // GST TYPE LABEL
  // ===================================================

  const gstTypeLabel =
    !isGSTInvoice
      ? invoiceType
      : calc.isInterstate
        ? "Inter-State — IGST 5%"
        : "Intra-State — CGST 2.5% + SGST 2.5%";

  // ===================================================
  // GST BREAKDOWN
  // ===================================================

  const renderGSTBreakdown = () => {
    if (!isGSTInvoice) {
      return null;
    }

    return (
      <div className="space-y-2">
        {calc.isInterstate ? (
          <SummaryRow
            label="IGST 5%"
            value={calc.igst}
          />
        ) : (
          <>
            <SummaryRow
              label="CGST 2.5%"
              value={calc.cgst}
            />

            <SummaryRow
              label="SGST 2.5%"
              value={calc.sgst}
            />
          </>
        )}

        <SummaryRow
          label="Total GST"
          value={calc.totalGst}
          bold
        />
      </div>
    );
  };

  // ===================================================
  // ITEM INPUT
  // ===================================================

  const renderItemInput = (
    item,
    field,
    type = "text",
    extraProps = {}
  ) => (
    <input
      type={type}
      value={item[field]}
      onChange={(e) =>
        handleItemChange(
          item.id,
          field,
          e.target.value
        )
      }
      className={INPUT_STYLE}
      {...extraProps}
    />
  );

  // ===================================================
  // ITEM TOTAL
  // ===================================================

  const getItemTotal = (item) => {
    const taxable =
      (Number(item.quantity) || 0) *
      (Number(item.price) || 0);

    return (
      taxable +
      (taxable * gstRate) / 100
    );
  };

  // ===================================================
  // PAGE UI
  // ===================================================

  return (
    <>
      {/* ==============================================
          PRINT STYLE
      ============================================== */}

      <style>
        {`
          @media print {
            body {
              background: #fff !important;
            }

            .no-print {
              display: none !important;
            }

            .print-container {
              max-width: none !important;
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              background: white !important;
            }

            .print-card {
              box-shadow: none !important;
              border: 1px solid #222 !important;
              break-inside: avoid;
            }

            input,
            select,
            textarea {
              border: none !important;
              background: transparent !important;
              box-shadow: none !important;
            }

            @page {
              size: A4;
              margin: 10mm;
            }
          }
        `}
      </style>

      <div className="print-container mx-auto min-h-screen max-w-7xl bg-slate-50 p-4 font-sans text-slate-800 sm:p-8">

        {/* ============================================
            PAGE HEADER
        ============================================ */}

        <div className="no-print mb-6 flex flex-col gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row md:items-center md:justify-between">

          <div>

            <p className="text-xs font-black uppercase tracking-widest text-amber-600">
              Invoice Management
            </p>

            <h1 className="mt-1 text-3xl font-black text-slate-900">
              Create New Invoice
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Create GST, Non-GST and Without GST invoices.
            </p>

          </div>

          <button
            type="button"
            onClick={() =>
              navigate("/invoices")
            }
            className="rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-700"
          >
            ← Back to Bills
          </button>

        </div>

        <form
          onSubmit={handleSaveInvoice}
          className="space-y-6"
        >

          {/* ==========================================
              BUSINESS HEADER
          ========================================== */}

          <div className="print-card rounded-2xl border border-slate-300 bg-white shadow-sm">

            <div className="grid grid-cols-1 gap-5 p-6 md:grid-cols-[1fr_auto]">

              <div>

                <h2 className="text-3xl font-black uppercase tracking-wide text-slate-900">
                  {businessInfo.name}
                </h2>

                <div className="mt-3 space-y-1 text-sm text-slate-600">

                  <p>
                    {businessInfo.address}
                  </p>

                  <p>
                    Phone: {businessInfo.phone}
                  </p>

                  {businessInfo.email && (
                    <p>
                      Email: {businessInfo.email}
                    </p>
                  )}

                  <p>
                    GSTIN:{" "}
                    <b>
                      {businessInfo.gstin}
                    </b>
                  </p>

                  <p>
                    PAN:{" "}
                    <b>
                      {businessInfo.pan}
                    </b>
                  </p>

                </div>

              </div>

              <div className="flex items-start justify-end">

                <img
                  src={
                    businessInfo.logo ||
                    logoImg
                  }
                  alt="Business Logo"
                  className="h-24 w-32 rounded-lg object-contain"
                  onError={(e) => {
                    e.currentTarget.onerror =
                      null;

                    e.currentTarget.src =
                      logoImg;
                  }}
                />

              </div>

            </div>

            <div className="border-t-2 border-slate-800 px-6 py-3 text-center">

              <h3 className="text-lg font-black uppercase">
                {invoiceType}
              </h3>

            </div>

            {/* PRINT INVOICE NUMBER */}

            <div className="hidden border-t border-slate-300 p-3 text-sm print:block">

              <p>
                Bill No:{" "}
                <b>
                  {invoiceNo || "-"}
                </b>
              </p>

              <p>
                Invoice Date:{" "}
                {invoiceDate}
              </p>

              {panNumber && (
                <p>
                  Customer PAN:{" "}
                  {panNumber}
                </p>
              )}

              {!success && (
                <p className="font-bold">
                  Draft Preview — Not Yet Issued
                </p>
              )}

            </div>

          </div>

          {/* ==========================================
              INVOICE DETAILS
          ========================================== */}

          <div className="no-print rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">

            <h3 className="mb-5 text-sm font-black uppercase tracking-wider text-amber-600">
              Invoice Details
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">

              {/* AUTOMATIC BILL NUMBER */}

              <InputField
                label="Invoice Number"
                type="text"
                value={invoiceNo}
                readOnly
                placeholder={
                  numberLoading
                    ? "Loading..."
                    : "Invoice number"
                }
                inputClassName="bg-slate-100 font-black"
              />

              {/* INVOICE DATE */}

              <InputField
                label="Invoice Date"
                type="date"
                value={invoiceDate}
                onChange={(e) =>
                  setInvoiceDate(
                    e.target.value
                  )
                }
                required
              />

              {/* PAN NUMBER */}

              <InputField
                label="PAN Number"
                type="text"
                value={panNumber}
                maxLength={10}
                placeholder="Enter PAN Number"
                onChange={(e) =>
                  setPanNumber(
                    e.target.value
                      .toUpperCase()
                      .replace(
                        /[^A-Z0-9]/g,
                        ""
                      )
                      .slice(0, 10)
                  )
                }
              />

              {/* INVOICE TYPE */}

              <div>

                <label className="mb-1 block text-xs font-bold">
                  Invoice Type
                </label>

                <select
                  value={invoiceType}
                  disabled={
                    loading ||
                    Boolean(success)
                  }
                  onChange={(e) =>
                    handleInvoiceTypeChange(
                      e.target.value
                    )
                  }
                  className={INPUT_STYLE}
                >
                  {INVOICE_TYPES.map(
                    (type) => (
                      <option
                        key={type}
                        value={type}
                      >
                        {type}
                      </option>
                    )
                  )}
                </select>

              </div>

            </div>

            {numberError && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">

                <span>
                  {numberError}
                </span>

                <button
                  type="button"
                  onClick={() =>
                    setRefreshNumber(
                      (prev) => prev + 1
                    )
                  }
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white"
                >
                  Retry
                </button>

              </div>
            )}

          </div>

          {/* ==========================================
              CUSTOMER DETAILS
          ========================================== */}

          <div className={CARD_STYLE}>

            <h3 className={HEADING_STYLE}>
              Details of Receiver / Billed To
            </h3>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">

              <InputField
                label="Customer Name *"
                value={customer.name}
                required
                placeholder="Customer Name"
                onChange={(e) =>
                  handleCustomerChange(
                    "name",
                    e.target.value
                  )
                }
              />

              <InputField
                label="Mobile Number"
                value={customer.phone}
                placeholder="Mobile Number"
                onChange={(e) =>
                  handleCustomerChange(
                    "phone",
                    e.target.value
                  )
                }
              />

              {isGSTInvoice && (
                <InputField
                  label="Customer GSTIN"
                  value={customer.gstin}
                  placeholder="GSTIN"
                  onChange={(e) =>
                    handleCustomerChange(
                      "gstin",
                      e.target.value.toUpperCase()
                    )
                  }
                />
              )}

              <InputField
                label="Pincode"
                value={customer.pincode}
                maxLength={6}
                inputMode="numeric"
                placeholder="Enter 6 digit Pincode"
                onChange={(e) =>
                  fetchPincodeDetails(
                    e.target.value
                  )
                }
              >
                {pincodeLoading && (
                  <p className="mt-1 text-xs font-bold text-amber-600">
                    Fetching city and state...
                  </p>
                )}

                {!pincodeLoading &&
                  pincodeMessage && (
                    <p className="mt-1 text-xs font-bold text-emerald-700">
                      {pincodeMessage}
                    </p>
                  )}
              </InputField>

              <InputField
                label="Customer Address *"
                multiline
                rows={2}
                required
                className="md:col-span-2 lg:col-span-4"
                value={
                  customer.billingAddress
                }
                placeholder="Enter complete customer address"
                onChange={(e) =>
                  handleCustomerChange(
                    "billingAddress",
                    e.target.value
                  )
                }
              />

              <InputField
                label="City"
                value={customer.city}
                onChange={(e) =>
                  handleCustomerChange(
                    "city",
                    e.target.value
                  )
                }
              />

              <InputField
                label="State"
                value={customer.state}
                placeholder="Rajasthan"
                onChange={(e) =>
                  handleStateChange(
                    e.target.value
                  )
                }
              />

              <InputField
                label="State Code"
                value={
                  customer.stateCode
                }
                maxLength={2}
                inputMode="numeric"
                placeholder="08"
                onChange={(e) =>
                  handleStateCodeChange(
                    e.target.value
                  )
                }
              />

              <InputField
                label="Shipping Address"
                value={
                  customer.shippingAddress
                }
                onChange={(e) =>
                  handleCustomerChange(
                    "shippingAddress",
                    e.target.value
                  )
                }
              />

              {/* PLACE OF SUPPLY */}

              <div className="md:col-span-2 lg:col-span-4">

                <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">

                  <div>

                    <p className="text-[10px] font-black uppercase text-emerald-700">
                      Place of Supply
                    </p>

                    <p className="mt-1 font-black text-emerald-900">
                      {placeOfSupply}
                    </p>

                  </div>

                  <div className="sm:text-right">

                    <p className="text-[10px] font-black uppercase text-slate-500">
                      GST Type
                    </p>

                    <p className="mt-1 text-sm font-black">
                      {gstTypeLabel}
                    </p>

                  </div>

                </div>

              </div>

            </div>

          </div>

          {/* ==========================================
              PRODUCTS
          ========================================== */}

          <div className="print-card overflow-hidden rounded-3xl border border-slate-300 bg-white shadow-sm">

            <div className="no-print flex flex-col gap-3 border-b border-slate-300 p-4 sm:p-6 md:flex-row md:items-center md:justify-between">

              <div>

                <h3 className="text-sm font-black uppercase tracking-wider text-amber-600">
                  Products / Items
                </h3>

                <p className="mt-1 text-xs text-slate-500">
                  Product ID manually enter karein.
                </p>

              </div>

              <button
                type="button"
                onClick={addItemRow}
                className="rounded-xl bg-amber-600 px-4 py-3 text-xs font-bold text-white transition hover:bg-amber-700"
              >
                + Add Item
              </button>

            </div>

            {/* ========================================
                DESKTOP PRODUCT TABLE
            ======================================== */}

            <div className="hidden overflow-x-auto lg:block print:block">

              <table className="w-full min-w-[1000px] border-collapse text-xs print:min-w-0">

                <thead>

                  <tr className="bg-slate-100 text-left text-[11px] font-black uppercase text-slate-600">

                    <th className="border p-3">
                      #
                    </th>

                    <th className="border p-3">
                      Product ID
                    </th>

                    <th className="border p-3">
                      Product Name
                    </th>

                    <th className="border p-3">
                      HSN
                    </th>

                    <th className="border p-3">
                      Qty
                    </th>

                    <th className="border p-3">
                      Rate
                    </th>

                    {isGSTInvoice && (
                      <th className="border p-3">
                        GST
                      </th>
                    )}

                    <th className="border p-3">
                      Amount
                    </th>

                    <th className="no-print border p-3">
                      Action
                    </th>

                  </tr>

                </thead>

                <tbody>

                  {items.map(
                    (item, index) => (
                      <tr
                        key={item.id}
                        className="border-b"
                      >

                        <td className="border p-2 text-center">
                          {index + 1}
                        </td>

                        <td className="border p-2">
                          {renderItemInput(
                            item,
                            "productId"
                          )}
                        </td>

                        <td className="border p-2">
                          {renderItemInput(
                            item,
                            "productName"
                          )}
                        </td>

                        <td className="border p-2">
                          {renderItemInput(
                            item,
                            "hsnCode"
                          )}
                        </td>

                        <td className="border p-2">
                          {renderItemInput(
                            item,
                            "quantity",
                            "number",
                            {
                              min: 1,
                            }
                          )}
                        </td>

                        <td className="border p-2">
                          {renderItemInput(
                            item,
                            "price",
                            "number",
                            {
                              min: 0,
                              step: "0.01",
                            }
                          )}
                        </td>

                        {isGSTInvoice && (
                          <td className="border p-2 text-center font-bold text-amber-700">
                            5%
                          </td>
                        )}

                        <td className="border p-2 text-right font-black">
                          ₹{formatCurrency(
                            getItemTotal(item)
                          )}
                        </td>

                        <td className="no-print border p-2 text-center">

                          <button
                            type="button"
                            disabled={
                              items.length === 1
                            }
                            onClick={() =>
                              removeItemRow(
                                item.id
                              )
                            }
                            className="rounded-lg bg-red-50 px-3 py-2 font-bold text-red-600 disabled:opacity-40"
                          >
                            Remove
                          </button>

                        </td>

                      </tr>
                    )
                  )}

                </tbody>

              </table>

            </div>

            {/* ========================================
                MOBILE PRODUCT CARDS
            ======================================== */}

            <div className="space-y-4 p-4 lg:hidden print:hidden">

              {items.map(
                (item, index) => (
                  <div
                    key={item.id}
                    className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4"
                  >

                    <div className="flex items-center justify-between">

                      <h4 className="font-black">
                        Item {index + 1}
                      </h4>

                      <button
                        type="button"
                        disabled={
                          items.length === 1
                        }
                        onClick={() =>
                          removeItemRow(
                            item.id
                          )
                        }
                        className="rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-600 disabled:opacity-40"
                      >
                        Remove
                      </button>

                    </div>

                    <div className="grid grid-cols-2 gap-3">

                      <InputField
                        label="Product ID"
                        value={
                          item.productId
                        }
                        onChange={(e) =>
                          handleItemChange(
                            item.id,
                            "productId",
                            e.target.value
                          )
                        }
                      />

                      <InputField
                        label="HSN Code"
                        value={
                          item.hsnCode
                        }
                        onChange={(e) =>
                          handleItemChange(
                            item.id,
                            "hsnCode",
                            e.target.value
                          )
                        }
                      />

                    </div>

                    <InputField
                      label="Product Name"
                      value={
                        item.productName
                      }
                      onChange={(e) =>
                        handleItemChange(
                          item.id,
                          "productName",
                          e.target.value
                        )
                      }
                    />

                    <div className="grid grid-cols-2 gap-3">

                      <InputField
                        label="Quantity"
                        type="number"
                        min={1}
                        value={
                          item.quantity
                        }
                        onChange={(e) =>
                          handleItemChange(
                            item.id,
                            "quantity",
                            e.target.value
                          )
                        }
                      />

                      <InputField
                        label="Rate"
                        type="number"
                        min={0}
                        step="0.01"
                        value={
                          item.price
                        }
                        onChange={(e) =>
                          handleItemChange(
                            item.id,
                            "price",
                            e.target.value
                          )
                        }
                      />

                    </div>

                    {isGSTInvoice && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-center font-black text-amber-700">
                        GST 5%
                      </div>
                    )}

                    <div className="flex items-center justify-between rounded-xl bg-white p-3">

                      <span className="text-sm font-bold">
                        Item Amount
                      </span>

                      <span className="text-lg font-black">
                        ₹{formatCurrency(
                          getItemTotal(item)
                        )}
                      </span>

                    </div>

                  </div>
                )
              )}

            </div>

          </div>

          {/* ==========================================
              BANK DETAILS AND SUMMARY
          ========================================== */}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

            {/* BANK DETAILS */}

            <div className={CARD_STYLE}>

              <h3 className={HEADING_STYLE}>
                Bank Details
              </h3>

              <div className="space-y-2 text-sm">

                {[
                  [
                    "Bank Name",
                    businessInfo.bankName,
                  ],

                  [
                    "A/C Holder",
                    businessInfo.accountHolder,
                  ],

                  [
                    "A/C Number",
                    businessInfo.accountNo,
                  ],

                  [
                    "IFSC Code",
                    businessInfo.ifsc,
                  ],

                  [
                    "Branch",
                    businessInfo.branch,
                  ],

                  [
                    "UPI ID",
                    businessInfo.upiId,
                  ],
                ].map(
                  ([label, value]) => (
                    <div
                      key={label}
                      className="flex justify-between gap-4"
                    >

                      <span className="font-bold">
                        {label}:
                      </span>

                      <span className="text-right">
                        {value}
                      </span>

                    </div>
                  )
                )}

              </div>

              {/* TERMS AND CONDITIONS */}

              <div className="mt-6">

                <h4 className="mb-2 text-xs font-black uppercase">
                  Terms & Conditions
                </h4>

                <textarea
                  rows={6}
                  value={
                    businessInfo.terms
                  }
                  onChange={(e) =>
                    setBusinessInfo(
                      (prev) => ({
                        ...prev,

                        terms:
                          e.target.value,
                      })
                    )
                  }
                  className={`no-print ${INPUT_STYLE}`}
                />

                <div className="hidden whitespace-pre-line text-[10px] leading-5 print:block">
                  {businessInfo.terms}
                </div>

              </div>

            </div>

            {/* ========================================
                INVOICE SUMMARY
            ======================================== */}

            <div className={CARD_STYLE}>

              <h3 className={HEADING_STYLE}>
                Invoice Summary
              </h3>

              <SummaryRow
                label="Total Amount Before Tax"
                value={calc.totalTaxable}
                bold
              />

              {isGSTInvoice && (
                <div className="border-b py-3">

                  <h4 className="mb-2 text-xs font-black uppercase text-slate-500">
                    GST Details
                  </h4>

                  {renderGSTBreakdown()}

                </div>
              )}

              {/* SHIPPING */}

              <div className="flex items-center justify-between border-b py-3 text-sm">

                <span>
                  Shipping Charges
                </span>

                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={
                    shippingCharges
                  }
                  onChange={(e) =>
                    setShippingCharges(
                      e.target.value
                    )
                  }
                  className="no-print w-28 rounded-lg border border-slate-300 bg-white p-2 text-right"
                />

                <span className="hidden font-bold print:block">
                  ₹{formatCurrency(
                    calc.shipping
                  )}
                </span>

              </div>

              <SummaryRow
                label="Round Off"
                value={calc.roundOff}
              />

              {/* GRAND TOTAL */}

              <div className="mt-3 flex justify-between rounded-xl bg-slate-900 px-4 py-4 text-lg font-black text-white">

                <span>
                  Total Amount After Tax
                </span>

                <span>
                  ₹{formatCurrency(
                    calc.grandTotal
                  )}
                </span>

              </div>

              {/* AMOUNT IN WORDS */}

              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4">

                <p className="mb-1 text-[10px] font-black uppercase text-amber-800">
                  Amount in Words
                </p>

                <p className="text-sm font-bold">
                  {amountInWords}
                </p>

              </div>

              {/* PLACE OF SUPPLY */}

              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">

                <div className="flex justify-between gap-4">

                  <span className="text-xs font-black uppercase text-emerald-700">
                    Place of Supply
                  </span>

                  <span className="text-sm font-black text-emerald-900">
                    {placeOfSupply}
                  </span>

                </div>

              </div>

              {/* TAX SUMMARY */}

              {isGSTInvoice && (
                <div className="mt-4 rounded-xl border border-slate-300 p-4">

                  <p className="mb-2 text-[10px] font-black uppercase text-slate-500">
                    Tax Summary
                  </p>

                  {renderGSTBreakdown()}

                </div>
              )}

            </div>

          </div>

          {/* ==========================================
              AUTHORIZED SIGNATURE
          ========================================== */}

          <div className={CARD_STYLE}>

            <div className="flex min-h-[145px] items-end justify-end">

              <div className="w-56 text-center">

                {businessInfo.signature && (
                  <img
                    src={
                      businessInfo.signature
                    }
                    alt="Signature"
                    className="mx-auto mb-2 h-16 object-contain"
                  />
                )}

                <div className="border-t border-slate-800 pt-2 text-xs font-bold">
                  Authorized Signature
                </div>

                <p className="mt-1 text-xs">
                  For {businessInfo.name}
                </p>

              </div>

            </div>

          </div>

          {/* ==========================================
              ERROR MESSAGE
          ========================================== */}

          {error && (
            <div className="no-print rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
              ⚠️ {error}
            </div>
          )}

          {/* ==========================================
              SUCCESS MESSAGE
          ========================================== */}

          {success && (
            <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-700">
              ✅ {success}
            </div>
          )}

          {/* ==========================================
              ACTION BUTTONS
          ========================================== */}

          <div className="no-print flex flex-col gap-3 sm:flex-row">

            <button
              type="button"
              disabled={
                numberLoading ||
                !invoiceNo
              }
              onClick={() =>
                window.print()
              }
              className="flex-1 rounded-2xl bg-slate-800 p-4 text-sm font-black text-white shadow-lg transition hover:bg-slate-700 disabled:opacity-50"
            >
              Print Preview
            </button>

            <button
              type="submit"
              disabled={
                loading ||
                numberLoading ||
                !invoiceNo ||
                Boolean(success)
              }
              className="flex-[2] rounded-2xl bg-amber-600 p-4 text-sm font-black text-white shadow-lg transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? "Generating Invoice..."
                : numberLoading
                  ? "Loading Bill Number..."
                  : success
                    ? "Invoice Saved"
                    : "Save & Generate Invoice →"}
            </button>

          </div>

        </form>

      </div>

    </>
  );
}