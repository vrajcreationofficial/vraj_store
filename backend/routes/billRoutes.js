const express = require("express");

const {
  getNextBillNumber,
  generateBill,
  getAllBills,
  getBillById,
  updateBill,
  deleteBill,
} = require("../controllers/billController");

const protect = require("../middleware/authMiddleware");

const router = express.Router();

// =====================================================
// GET NEXT BILL NUMBER BY INVOICE TYPE
// =====================================================

router.get(
  "/next-number",
  protect,
  getNextBillNumber
);

// =====================================================
// GENERATE NEW BILL
// =====================================================

router.post(
  "/generate",
  protect,
  generateBill
);

// =====================================================
// GET ALL BILLS
// =====================================================

router.get(
  "/",
  protect,
  getAllBills
);

// =====================================================
// GET SINGLE BILL
// =====================================================

router.get(
  "/:id",
  protect,
  getBillById
);

// =====================================================
// UPDATE BILL
// =====================================================

router.put(
  "/:id",
  protect,
  updateBill
);

// =====================================================
// DELETE BILL
// =====================================================

router.delete(
  "/:id",
  protect,
  deleteBill
);

module.exports = router;