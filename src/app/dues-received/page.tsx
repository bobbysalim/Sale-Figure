"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Bill = {
  id: string;
  category: string;
  date: string;
  billNo: string;
  outlet: string;
  company: string;
  guest: string;
  total: number;
  dues: number;
  received: number;
  pending: number;
};

const money = (value: number) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default function DuesReceivedPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [bills, setBills] = useState<Bill[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [receivedDate, setReceivedDate] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("cash");
  const [remarks, setRemarks] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [userId, setUserId] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");

    try {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        router.replace("/login");
        return;
      }

      setUserId(auth.user.id);

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("role,is_active")
        .eq("id", auth.user.id)
        .single();

      if (!profile?.is_active) {
        await supabase.auth.signOut();
        router.replace("/login");
        return;
      }

      const { data: permission } = await supabase
        .from("user_permissions")
        .select("can_view,can_new_entry")
        .eq("user_id", auth.user.id)
        .maybeSingle();

      const admin = profile.role === "admin";

      if (!admin && (!permission?.can_view || !permission?.can_new_entry)) {
        router.replace("/dashboard");
        return;
      }

      const [
        roomResult,
        restaurantResult,
        banquetResult,
        paymentResult,
        receivedResult,
      ] = await Promise.all([
        supabase.from("room_sales").select("*"),
        supabase.from("restaurant_sales").select("*"),
        supabase.from("banquet_sales").select("*"),
        supabase.from("sale_payments").select("*"),
        supabase.from("dues_received").select("sale_category,sale_id,amount"),
      ]);

      const results = [
        roomResult,
        restaurantResult,
        banquetResult,
        paymentResult,
        receivedResult,
      ];

      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;

      const payments = paymentResult.data || [];
      const receipts = receivedResult.data || [];

      function makeBill(
        row: any,
        category: string,
        outlet: string,
        total: number
      ): Bill {
        const dues = payments
          .filter(
            (p: any) =>
              p.sale_category === category &&
              p.sale_id === row.id &&
              p.payment_mode === "dues"
          )
          .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);

        const received = receipts
          .filter(
            (r: any) =>
              r.sale_category === category && r.sale_id === row.id
          )
          .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);

        return {
          id: row.id,
          category,
          date: row.sale_date || "",
          billNo: row.bill_no || (category === "banquet" ? "Non-Taxable" : ""),
          outlet,
          company: row.company_name || "",
          guest: row.guest_name || "",
          total: Number(total || 0),
          dues,
          received,
          pending: Math.max(0, Number((dues - received).toFixed(2))),
        };
      }

      const allBills: Bill[] = [
        ...(roomResult.data || []).map((r: any) =>
          makeBill(r, "room", "Room", r.total_bill)
        ),
        ...(restaurantResult.data || []).map((r: any) =>
          makeBill(r, "restaurant", r.outlet || "Restaurant", r.total_sale_amount)
        ),
        ...(banquetResult.data || []).map((r: any) =>
          makeBill(
            r,
            "banquet",
            r.sale_type === "taxable"
              ? "Banquet Taxable"
              : "Banquet Non-Taxable",
            r.total_bill
          )
        ),
      ];

      const pendingBills = allBills
        .filter((b) => b.pending > 0.009)
        .sort((a, b) => b.date.localeCompare(a.date));

      setBills(pendingBills);
    } catch (e: any) {
      setError(e.message || "Data load nahi ho paaya.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setReceivedDate(today());
    loadData();
  }, []);

  const selectedBill = bills.find(
    (b) => `${b.category}:${b.id}` === selectedId
  );

  async function saveReceipt(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    if (!selectedBill) {
      setError("Pehle pending bill select kijiye.");
      return;
    }

    const receiveAmount = Number(amount);

    if (!Number.isFinite(receiveAmount) || receiveAmount <= 0) {
      setError("Valid received amount enter kijiye.");
      return;
    }

    if (receiveAmount > selectedBill.pending + 0.001) {
      setError("Received amount pending dues se zyada nahi ho sakta.");
      return;
    }

    if (!receivedDate) {
      setError("Received date select kijiye.");
      return;
    }

    setSaving(true);

    try {
      const { error: insertError } = await supabase
        .from("dues_received")
        .insert({
          sale_category: selectedBill.category,
          sale_id: selectedBill.id,
          guest_name: selectedBill.guest || selectedBill.company || "N/A",
          received_date: receivedDate,
          amount: receiveAmount,
          payment_mode: paymentMode,
          remarks: remarks.trim() || null,
          received_by: userId,
        });

      if (insertError) throw insertError;

      setMessage("Payment successfully received.");
      setAmount("");
      setRemarks("");
      setSelectedId("");

      await loadData();
    } catch (e: any) {
      setError(e.message || "Payment save nahi ho paayi.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-100 p-8 text-center">
        Loading...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Dues Received
            </h1>
            <p className="text-sm text-slate-500">
              Receive outstanding payments against original bills.
            </p>
          </div>

          <button
            onClick={() => router.push("/dashboard")}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700"
          >
            Back to Dashboard
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-100 p-3 text-red-700">
            {error}
          </div>
        )}

        {message && (
          <div className="mb-4 rounded-lg bg-green-100 p-3 text-green-700">
            {message}
          </div>
        )}

        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Pending Bills</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {bills.length}
            </p>
          </div>

          <div className="rounded-xl border bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Total Outstanding Dues</p>
            <p className="mt-2 text-2xl font-bold text-red-600">
              ₹{money(bills.reduce((sum, b) => sum + b.pending, 0))}
            </p>
          </div>
        </div>

        <form
          onSubmit={saveReceipt}
          className="space-y-5 rounded-xl border bg-white p-5 shadow-sm sm:p-7"
        >
          <h2 className="text-lg font-bold text-slate-800">
            Receive Payment
          </h2>

          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Select Original Bill
            </label>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setAmount("");
              }}
              required
              className="w-full rounded-lg border border-slate-300 p-3 text-slate-800"
            >
              <option value="">Select pending bill</option>
              {bills.map((b) => (
                <option
                  key={`${b.category}:${b.id}`}
                  value={`${b.category}:${b.id}`}
                >
                  {b.date} | {b.outlet} | {b.billNo} | {b.company || b.guest || "N/A"} | Pending ₹{money(b.pending)}
                </option>
              ))}
            </select>
          </div>

          {selectedBill && (
            <div className="grid gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <p><b>Company:</b> {selectedBill.company || "—"}</p>
              <p><b>Guest:</b> {selectedBill.guest || "—"}</p>
              <p><b>Outlet:</b> {selectedBill.outlet}</p>
              <p><b>Bill No:</b> {selectedBill.billNo}</p>
              <p><b>Original Dues:</b> ₹{money(selectedBill.dues)}</p>
              <p><b>Already Received:</b> ₹{money(selectedBill.received)}</p>
              <p className="font-bold text-red-600 sm:col-span-2">
                Pending Balance: ₹{money(selectedBill.pending)}
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Received Date
              </label>
              <input
                type="date"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Received Amount (₹)
              </label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                max={selectedBill?.pending || undefined}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                placeholder="Enter amount"
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Payment Mode
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-3"
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="upi">UPI</option>
                <option value="neft">NEFT</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">
                Remarks
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional remarks"
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || !selectedBill}
            className="w-full rounded-lg bg-red-600 px-5 py-3 font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {saving ? "Saving..." : "Receive Payment"}
          </button>
        </form>

        <div className="mt-7 overflow-x-auto rounded-xl border bg-white shadow-sm">
          <div className="border-b p-4">
            <h2 className="font-bold text-slate-800">Pending Bills</h2>
          </div>

          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-red-600 text-white">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Bill No</th>
                <th className="p-3">Company / Guest</th>
                <th className="p-3">Outlet</th>
                <th className="p-3 text-right">Original Dues</th>
                <th className="p-3 text-right">Received</th>
                <th className="p-3 text-right">Pending</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr
                  key={`${b.category}:${b.id}`}
                  className="border-t hover:bg-slate-50"
                >
                  <td className="p-3">{b.date}</td>
                  <td className="p-3">{b.billNo}</td>
                  <td className="p-3">{b.company || b.guest || "—"}</td>
                  <td className="p-3">{b.outlet}</td>
                  <td className="p-3 text-right">₹{money(b.dues)}</td>
                  <td className="p-3 text-right">₹{money(b.received)}</td>
                  <td className="p-3 text-right font-bold text-red-600">
                    ₹{money(b.pending)}
                  </td>
                </tr>
              ))}

              {bills.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    No pending dues found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}

