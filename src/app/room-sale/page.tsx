"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const paymentModes = ["cash", "card", "upi", "neft", "dues"] as const;

type PaymentMode = (typeof paymentModes)[number];
type Payments = Record<PaymentMode, string>;

const emptyPayments: Payments = {
  cash: "",
  card: "",
  upi: "",
  neft: "",
  dues: "",
};

const money = (value: number) =>
  Number.isFinite(value) ? Number(value.toFixed(2)) : 0;

// Bill Number ke last numeric part ko increment karta hai.
function incrementBillNo(value: string): string {
  const match = value.trim().match(/^(.*?)(\d+)$/);

  if (!match) return value.trim() + "1";

  const prefix = match[1];
  const digits = match[2].split("");

  let carry = true;

  for (let i = digits.length - 1; i >= 0 && carry; i--) {
    const digit = Number(digits[i]);

    if (digit === 9) {
      digits[i] = "0";
    } else {
      digits[i] = String(digit + 1);
      carry = false;
    }
  }

  if (carry) {
    digits.unshift("1");
  }

  return prefix + digits.join("");
}

export default function RoomSalePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [allowed, setAllowed] = useState(false);

  const [saleDate, setSaleDate] = useState("");
  const [billNo, setBillNo] = useState("1");
  const [companyName, setCompanyName] = useState("");
  const [roomNo, setRoomNo] = useState("");
  const [roomRent, setRoomRent] = useState("");
  const [noOfDays, setNoOfDays] = useState("1");
  const [foodAmt, setFoodAmt] = useState("");
  const [laundryAmt, setLaundryAmt] = useState("");
  const [payments, setPayments] = useState<Payments>(emptyPayments);

  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function initialize() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("role, is_active")
        .eq("id", user.id)
        .single();

      if (!profile || !profile.is_active) {
        router.replace("/login");
        return;
      }

      const { data: permission } = await supabase
        .from("user_permissions")
        .select("can_new_entry")
        .eq("user_id", user.id)
        .single();

      if (
        profile.role !== "admin" &&
        permission?.can_new_entry !== true
      ) {
        router.replace("/dashboard");
        return;
      }

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      setSaleDate(
        `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`
      );

      const { data: lastSale, error } = await supabase
        .from("room_sales")
        .select("bill_no")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && lastSale?.bill_no != null) {
        setBillNo(incrementBillNo(String(lastSale.bill_no)));
      }

      setAllowed(true);
      setLoading(false);
    }

    initialize();
  }, [router]);

  const rent = money(Number(roomRent || 0) * Number(noOfDays || 0));
  const food = money(Number(foodAmt || 0));
  const laundry = money(Number(laundryAmt || 0));

  const rentGst = money(rent * 0.05);
  const foodGst = money(food * 0.05);
  const laundryGst = money(laundry * 0.18);

  const gst = money(rentGst + foodGst + laundryGst);
  const totalBill = money(rent + food + laundry + gst);

  const paymentTotal = money(
    paymentModes.reduce(
      (total, mode) => total + Number(payments[mode] || 0),
      0
    )
  );

  const balance = money(totalBill - paymentTotal);
  const paymentMatched = Math.abs(balance) < 0.01;

  function updatePayment(mode: PaymentMode, value: string) {
    setPayments((previous) => ({
      ...previous,
      [mode]: value,
    }));
  }

  function clearForm(nextBillNo: string) {
    setBillNo(nextBillNo);
    setCompanyName("");
    setRoomNo("");
    setRoomRent("");
    setNoOfDays("1");
    setFoodAmt("");
    setLaundryAmt("");
    setPayments(emptyPayments);
  }

  async function saveSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setErrorMessage("");

    if (!paymentMatched) {
      setErrorMessage("Payment total must equal Total Bill.");
      return;
    }

    if (totalBill <= 0) {
      setErrorMessage("Total Bill must be greater than zero.");
      return;
    }

    if (!billNo.trim() || !roomNo.trim() || !saleDate) {
      setErrorMessage("Date, Bill Number and Room Number are required.");
      return;
    }

    if (
      !Number.isInteger(Number(noOfDays)) ||
      Number(noOfDays) < 1
    ) {
      setErrorMessage("Number of days must be at least 1.");
      return;
    }

    if (
      paymentModes.some(
        (mode) => Number(payments[mode] || 0) < 0
      )
    ) {
      setErrorMessage("Payment amount cannot be negative.");
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("role, is_active")
        .eq("id", user.id)
        .single();

      const { data: permission } = await supabase
        .from("user_permissions")
        .select("can_new_entry")
        .eq("user_id", user.id)
        .single();

      if (
        !profile?.is_active ||
        (
          profile.role !== "admin" &&
          permission?.can_new_entry !== true
        )
      ) {
        throw new Error("You do not have permission to create entries.");
      }

      const { data: sale, error: saleError } = await supabase
        .from("room_sales")
        .insert({
          bill_no: billNo.trim(),
          sale_date: saleDate,
          guest_name: null,
          company_name: companyName.trim() || null,
          room_no: roomNo.trim(),
          room_rent: money(Number(roomRent || 0)),
          no_of_days: Number(noOfDays),
          total_rent: rent,
          food_amt: food,
          laundry_amt: laundry,
          gst,
          total_bill: totalBill,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (saleError) {
        throw new Error(saleError.message);
      }

      const paymentRows = paymentModes
        .filter((mode) => Number(payments[mode] || 0) > 0)
        .map((mode) => ({
          sale_category: "room",
          sale_id: sale.id,
          payment_mode: mode,
          amount: money(Number(payments[mode])),
        }));

      if (paymentRows.length > 0) {
        const { error: paymentError } = await supabase
          .from("sale_payments")
          .insert(paymentRows);

        if (paymentError) {
          throw new Error(
            "Sale saved, but payment saving failed: " +
            paymentError.message
          );
        }
      }

      // Next Bill Number automatically generate hoga.
      const nextNumber = incrementBillNo(billNo.trim());

      clearForm(nextNumber);
      setMessage("Room Sale saved successfully!");

    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to save sale."
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100";

  if (loading || !allowed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-white text-red-700">
        Loading Room Sale...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">

      <header className="relative flex items-center justify-between bg-red-700 px-6 py-5 shadow-lg">
        <div>
          <h1 className="text-2xl font-extrabold text-white">
            HOTEL VAIBHAV
          </h1>
          <p className="text-xs text-red-100">ROOM SALE ENTRY</p>
        </div>

        <img
          src="/hotel-vaibhav-logo.png"
          alt="Hotel Vaibhav Bhagalpur"
          className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full object-contain shadow-md"
        />

        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          className="rounded-lg bg-white px-5 py-2 font-bold text-red-700"
        >
          Dashboard
        </button>
      </header>

      <section className="mx-auto max-w-5xl p-5 py-10">

        <h2 className="mb-2 text-2xl font-bold text-red-800">
          Room Sale Entry
        </h2>

        <div className="mb-7 h-1 w-16 rounded bg-red-600" />

        <form
          onSubmit={saveSale}
          className="space-y-7 rounded-2xl border border-red-100 bg-white p-6 shadow-md md:p-8"
        >

          <div className="grid gap-5 sm:grid-cols-2">

            <div>
              <label className="mb-2 block text-sm font-semibold">Date</label>
              <input
                type="date"
                required
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Bill No.</label>
              <input
                required
                value={billNo}
                onChange={(e) => setBillNo(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Company Name</label>
              <input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className={inputClass}
                placeholder="Enter company name"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Room No.</label>
              <input
                required
                value={roomNo}
                onChange={(e) => setRoomNo(e.target.value)}
                className={inputClass}
                placeholder="Enter room number"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Room Rent</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={roomRent}
                onChange={(e) => setRoomRent(e.target.value)}
                className={inputClass}
                placeholder="0.00"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">No. Of Days</label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={noOfDays}
                onChange={(e) => setNoOfDays(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Total Rent</label>
              <input
                readOnly
                value={rent.toFixed(2)}
                className={`${inputClass} bg-slate-100 font-bold`}
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Food Amount</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={foodAmt}
                onChange={(e) => setFoodAmt(e.target.value)}
                className={inputClass}
                placeholder="0.00"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold">Laundry Amount</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={laundryAmt}
                onChange={(e) => setLaundryAmt(e.target.value)}
                className={inputClass}
                placeholder="0.00"
              />
            </div>

          </div>

          <div className="rounded-xl border border-red-100 bg-red-50/50 p-5">
            <h3 className="mb-4 text-lg font-bold text-red-800">
              Bill Calculation
            </h3>

            <div className="space-y-3 text-sm">

              <div className="flex justify-between">
                <span>Room Rent GST (5%)</span>
                <strong>₹ {rentGst.toFixed(2)}</strong>
              </div>

              <div className="flex justify-between">
                <span>Food GST (5%)</span>
                <strong>₹ {foodGst.toFixed(2)}</strong>
              </div>

              <div className="flex justify-between">
                <span>Laundry GST (18%)</span>
                <strong>₹ {laundryGst.toFixed(2)}</strong>
              </div>

              <div className="flex justify-between border-t border-red-200 pt-3">
                <span className="font-bold">Total GST</span>
                <strong>₹ {gst.toFixed(2)}</strong>
              </div>

              <div className="flex justify-between rounded-lg bg-red-700 p-4 text-lg font-extrabold text-white">
                <span>Total Bill</span>
                <span>₹ {totalBill.toFixed(2)}</span>
              </div>

            </div>
          </div>

          <div className="rounded-xl border border-red-100 p-5">
            <h3 className="mb-4 text-lg font-bold text-red-800">
              Payment Details
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">

              {paymentModes.map((mode) => (
                <div key={mode}>
                  <label className="mb-2 block text-sm font-semibold">
                    {mode.toUpperCase()}
                  </label>

                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={payments[mode]}
                    onChange={(e) => updatePayment(mode, e.target.value)}
                    className={inputClass}
                    placeholder="0.00"
                  />
                </div>
              ))}

            </div>

            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">

              <div className="flex justify-between">
                <span>Payment Total</span>
                <strong>₹ {paymentTotal.toFixed(2)}</strong>
              </div>

              <div className="flex justify-between text-lg font-bold">
                <span>Balance</span>
                <strong className={balance === 0 ? "text-green-700" : "text-red-700"}>
                  ₹ {balance.toFixed(2)}
                </strong>
              </div>

              <p className={`text-sm font-semibold ${paymentMatched ? "text-green-700" : "text-red-700"}`}>
                {paymentMatched ? "Payment Matched" : "Payment must equal Total Bill"}
              </p>

            </div>
          </div>

          {message && (
            <div className="rounded-lg bg-green-50 p-4 text-sm font-semibold text-green-700">
              {message}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-lg bg-red-50 p-4 text-sm font-semibold text-red-700">
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || !paymentMatched || totalBill <= 0}
            className="w-full rounded-lg bg-red-700 py-4 font-bold text-white shadow-md hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Room Sale"}
          </button>

        </form>
      </section>
    </main>
  );
}