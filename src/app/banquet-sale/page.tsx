"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

const venues = ["Jalsa", "Ground Floor", "Riwaz", "The Cube", "Board Room"];

const fixedItems = [
  "LCD Projector",
  "Sound System",
  "LED Wall",
  "DJ System",
  "Decoration",
];

function incrementBillNo(value: string): string {
  const match = value.trim().match(/^(.*?)(\d+)$/);
  if (!match) return value.trim() + "1";

  const prefix = match[1];
  const digits = match[2].split("");
  let carry = true;

  for (let i = digits.length - 1; i >= 0 && carry; i--) {
    const digit = Number(digits[i]);
    if (digit === 9) digits[i] = "0";
    else {
      digits[i] = String(digit + 1);
      carry = false;
    }
  }

  if (carry) digits.unshift("1");
  return prefix + digits.join("");
}

export default function BanquetSalePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [message, setMessage] = useState("");

  const [saleDate, setSaleDate] = useState("");
  const [billNo, setBillNo] = useState("1");
  const [venue, setVenue] = useState("Jalsa");
  const [saleType, setSaleType] = useState("taxable");

  const [guestName, setGuestName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [foodAmount, setFoodAmount] = useState("");

  const [items, setItems] = useState<Record<string, string>>({
    "LCD Projector": "",
    "Sound System": "",
    "LED Wall": "",
    "DJ System": "",
    "Decoration": "",
  });

  const [extraItems, setExtraItems] = useState<
    { item_name: string; amount: string }[]
  >([]);

  const [newItemName, setNewItemName] = useState("");
  const [newItemAmount, setNewItemAmount] = useState("");

  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [upi, setUpi] = useState("");
  const [neft, setNeft] = useState("");
  const [dues, setDues] = useState("");

  const number = (value: string) => Number(value || 0);
  const money = (value: number) => Number(value || 0).toFixed(2);

  useEffect(() => {
    async function loadInitialData() {
      const { data: authData } = await supabase.auth.getUser();

      if (!authData.user) {
        router.replace("/login");
        return;
      }

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);

      const localDate = new Date(
        yesterday.getTime() -
          yesterday.getTimezoneOffset() * 60000
      ).toISOString().slice(0, 10);

      setSaleDate(localDate);

      const { data } = await supabase
        .from("banquet_sales")
        .select("bill_no")
        .eq("sale_type", "taxable")
        .not("bill_no", "is", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data?.bill_no) {
        setBillNo(incrementBillNo(data.bill_no));
      }

      setPageLoading(false);
    }

    loadInitialData();
  }, [router]);

  const food = number(foodAmount);

  const otherItemsTotal = useMemo(() => {
    const fixedTotal = Object.values(items).reduce(
      (sum, value) => sum + number(value),
      0
    );

    const extraTotal = extraItems.reduce(
      (sum, item) => sum + number(item.amount),
      0
    );

    return fixedTotal + extraTotal;
  }, [items, extraItems]);

  const gst = useMemo(() => {
    if (saleType === "non_taxable") return 0;

    return Number(
      (food * 0.05 + otherItemsTotal * 0.18).toFixed(2)
    );
  }, [saleType, food, otherItemsTotal]);

  const totalBill = Number(
    (food + otherItemsTotal + gst).toFixed(2)
  );

  const paymentTotal =
    number(cash) +
    number(card) +
    number(upi) +
    number(neft) +
    number(dues);

  const balance = Number((totalBill - paymentTotal).toFixed(2));

  function addExtraItem() {
    setMessage("");

    if (!newItemName.trim()) {
      setMessage("Extra Item ka naam enter kijiye.");
      return;
    }

    if (number(newItemAmount) <= 0) {
      setMessage("Extra Item ka valid amount enter kijiye.");
      return;
    }

    setExtraItems((previous) => [
      ...previous,
      {
        item_name: newItemName.trim(),
        amount: newItemAmount,
      },
    ]);

    setNewItemName("");
    setNewItemAmount("");
  }

  function removeExtraItem(index: number) {
    setExtraItems((previous) =>
      previous.filter((_, i) => i !== index)
    );
  }

  async function saveSale() {
    setMessage("");

    if (!saleDate || !venue || !guestName.trim()) {
      setMessage("Date, Venue aur Guest Name zaroori hain.");
      return;
    }

    if (saleType === "taxable" && !billNo.trim()) {
      setMessage("Bill No enter kijiye.");
      return;
    }

    if (food < 0 || otherItemsTotal < 0) {
      setMessage("Amount negative nahi ho sakta.");
      return;
    }

    if (totalBill <= 0) {
      setMessage("Sale Amount enter kijiye.");
      return;
    }

    if (
      [cash, card, upi, neft, dues].some(
        (value) => number(value) < 0
      )
    ) {
      setMessage("Payment amount negative nahi ho sakta.");
      return;
    }

    if (balance < -0.01) {
      setMessage("Payment Total, Total Bill se zyada hai.");
      return;
    }

    if (Math.abs(balance) > 0.01) {
      setMessage(
        "Rs. " + money(balance) + " ka payment balance baaki hai."
      );
      return;
    }

    setLoading(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        throw new Error("Login session nahi mila. Dobara login kijiye.");
      }

      const itemRows = [
        ...fixedItems
          .filter((name) => number(items[name]) > 0)
          .map((name) => ({
            item_name: name,
            amount: number(items[name]),
          })),

        ...extraItems
          .filter((item) => number(item.amount) > 0)
          .map((item) => ({
            item_name: item.item_name,
            amount: number(item.amount),
          })),
      ];

      const { data: sale, error: saleError } = await supabase
        .from("banquet_sales")
        .insert({
          bill_no:
            saleType === "taxable" ? billNo.trim() : null,
          sale_date: saleDate,
          venue,
          sale_type: saleType,
          guest_name: guestName.trim(),
          company_name: companyName.trim() || null,
          food_amount: food,
          gst,
          total_bill: totalBill,
          created_by: authData.user.id,
        })
        .select("id")
        .single();

      if (saleError) throw saleError;

      if (itemRows.length > 0) {
        const rows = itemRows.map((item) => ({
          banquet_sale_id: sale.id,
          item_name: item.item_name,
          amount: item.amount,
        }));

        const { error } = await supabase
          .from("banquet_items")
          .insert(rows);

        if (error) {
          throw new Error(
            "Sale save ho gayi, lekin item details save nahi hui: " +
              error.message
          );
        }
      }

      const paymentRows = [
        { payment_mode: "cash", amount: number(cash) },
        { payment_mode: "card", amount: number(card) },
        { payment_mode: "upi", amount: number(upi) },
        { payment_mode: "neft", amount: number(neft) },
        { payment_mode: "dues", amount: number(dues) },
      ]
        .filter((item) => item.amount > 0)
        .map((item) => ({
          sale_category: "banquet",
          sale_id: sale.id,
          payment_mode: item.payment_mode,
          amount: item.amount,
          created_by: authData.user.id,
        }));

      if (paymentRows.length > 0) {
        const { error } = await supabase
          .from("sale_payments")
          .insert(paymentRows);

        if (error) {
          throw new Error(
            "Sale save ho gayi, lekin payment details save nahi hui: " +
              error.message
          );
        }
      }

      setMessage("Banquet Sale successfully save ho gayi.");

      if (saleType === "taxable") {
        setBillNo(incrementBillNo(billNo));
      }

      setGuestName("");
      setCompanyName("");
      setFoodAmount("");

      setItems({
        "LCD Projector": "",
        "Sound System": "",
        "LED Wall": "",
        "DJ System": "",
        "Decoration": "",
      });

      setExtraItems([]);
      setNewItemName("");
      setNewItemAmount("");

      setCash("");
      setCard("");
      setUpi("");
      setNeft("");
      setDues("");

    } catch (error: unknown) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Sale save nahi ho saki."
      );
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-gray-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100";

  const labelClass =
    "mb-1.5 block text-sm font-semibold text-gray-700";

  if (pageLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        Loading...
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50 px-3 py-5 sm:px-6">
      <div className="mx-auto max-w-5xl">

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-red-700 sm:text-3xl">
              Banquet Sale Entry
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              Hotel Vaibhav - Banquet Sales
            </p>
          </div>

          <button
            onClick={() => router.push("/dashboard")}
            className="rounded-lg border border-red-600 px-4 py-2 font-semibold text-red-700 hover:bg-red-50"
          >
            Dashboard
          </button>
        </div>

        {/* SALE DETAILS */}
        <section className="mb-5 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 border-b pb-3 text-lg font-bold">
            Sale Details
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

            <div>
              <label className={labelClass}>Date</label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Venue</label>
              <select
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className={inputClass}
              >
                {venues.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Sale Type</label>
              <select
                value={saleType}
                onChange={(e) => setSaleType(e.target.value)}
                className={inputClass}
              >
                <option value="taxable">Taxable</option>
                <option value="non_taxable">Non-Taxable</option>
              </select>
            </div>

            {saleType === "taxable" && (
              <div>
                <label className={labelClass}>Bill No</label>
                <input
                  value={billNo}
                  onChange={(e) => setBillNo(e.target.value)}
                  className={inputClass}
                />
              </div>
            )}

            <div>
              <label className={labelClass}>Guest Name</label>
              <input
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className={inputClass}
                placeholder="Guest Name"
              />
            </div>

            <div>
              <label className={labelClass}>Company Name</label>
              <input
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className={inputClass}
                placeholder="Company Name"
              />
            </div>

          </div>
        </section>

        {/* FOOD AMOUNT */}
        <section className="mb-5 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 border-b pb-3 text-lg font-bold">
            Food Details
          </h2>

          <div className="max-w-md">
            <label className={labelClass}>Food Amount (Rs.)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={foodAmount}
              onChange={(e) => setFoodAmount(e.target.value)}
              className={inputClass}
              placeholder="Food Amount"
            />
          </div>
        </section>

        {/* OTHER ITEMS */}
        <section className="mb-5 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 border-b pb-3 text-lg font-bold">
            Other Items
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {fixedItems.map((item) => (
              <div key={item}>
                <label className={labelClass}>{item} (Rs.)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={items[item]}
                  onChange={(e) =>
                    setItems((previous) => ({
                      ...previous,
                      [item]: e.target.value,
                    }))
                  }
                  className={inputClass}
                  placeholder="0.00"
                />
              </div>
            ))}
          </div>

          <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4">
            <h3 className="mb-3 font-bold text-red-800">
              Additional Items
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Item Name</label>
                <input
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  className={inputClass}
                  placeholder="Enter Item Name"
                />
              </div>

              <div>
                <label className={labelClass}>Amount (Rs.)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newItemAmount}
                  onChange={(e) => setNewItemAmount(e.target.value)}
                  className={inputClass}
                  placeholder="Amount"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={addExtraItem}
              className="mt-3 rounded-lg bg-red-700 px-5 py-2.5 font-semibold text-white hover:bg-red-800"
            >
              + Add Item
            </button>

            {extraItems.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-lg border bg-white">
                <table className="w-full min-w-[400px] text-sm">
                  <thead className="bg-gray-100">
                    <tr>
                      <th className="p-3 text-left">Item</th>
                      <th className="p-3 text-right">Amount</th>
                      <th className="p-3 text-center">Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {extraItems.map((item, index) => (
                      <tr key={index} className="border-t">
                        <td className="p-3">{item.item_name}</td>
                        <td className="p-3 text-right">
                          Rs.{money(number(item.amount))}
                        </td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => removeExtraItem(index)}
                            className="font-semibold text-red-600"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* BILL CALCULATION */}
        <section className="mb-5 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 border-b pb-3 text-lg font-bold">
            Bill Calculation
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

            <div>
              <label className={labelClass}>Food Amount (Rs.)</label>
              <input
                value={money(food)}
                readOnly
                className="w-full rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-gray-900"
              />
            </div>

            <div>
              <label className={labelClass}>Other Items Total (Rs.)</label>
              <input
                value={money(otherItemsTotal)}
                readOnly
                className="w-full rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-gray-900"
              />
            </div>

            {saleType === "taxable" && (
              <div>
                <label className={labelClass}>GST (Rs.)</label>
                <input
                  value={money(gst)}
                  readOnly
                className="w-full rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-gray-900"
                />
              </div>
            )}

            <div>
              <label className={labelClass}>Total Bill (Rs.)</label>
              <input
                value={money(totalBill)}
                readOnly
                className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 font-bold text-red-700"
              />
            </div>

          </div>

          {saleType === "taxable" && (
            <p className="mt-3 text-xs text-gray-500">
              Food GST: 5% | Other Items GST: 18%
            </p>
          )}

          {saleType === "non_taxable" && (
            <p className="mt-3 text-xs font-semibold text-green-700">
              Non-Taxable Sale: GST is not applicable.
            </p>
          )}
        </section>

        {/* PAYMENT DETAILS */}
        <section className="mb-5 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
          <h2 className="mb-4 border-b pb-3 text-lg font-bold">
            Payment Details
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { label: "Cash", value: cash, setter: setCash },
              { label: "Card", value: card, setter: setCard },
              { label: "UPI", value: upi, setter: setUpi },
              { label: "NEFT", value: neft, setter: setNeft },
              { label: "Dues", value: dues, setter: setDues },
            ].map((item) => (
              <div key={item.label}>
                <label className={labelClass}>
                  {item.label} (Rs.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.value}
                  onChange={(e) => item.setter(e.target.value)}
                  className={inputClass}
                  placeholder="0.00"
                />
              </div>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">

            <div className="rounded-lg bg-gray-100 p-4">
              <p className="text-sm text-gray-600">Total Payment</p>
              <p className="mt-1 text-xl font-bold">
                Rs.{money(paymentTotal)}
              </p>
            </div>

            <div className={Math.abs(balance) <= 0.01 ? "rounded-lg p-4 bg-green-100" : "rounded-lg p-4 bg-red-100"}>
              <p className="text-sm text-gray-600">Balance</p>
              <p className={Math.abs(balance) <= 0.01 ? "mt-1 text-xl font-bold text-green-700" : "mt-1 text-xl font-bold text-red-700"}>
                Rs.{money(balance)}
              </p>
            </div>

          </div>
        </section>

        {message && (
          <div className="mb-4 rounded-lg p-3 text-sm font-semibold bg-red-100 text-red-800">
            {message}
          </div>
        )}

        <div className="flex flex-wrap gap-3 pb-8">
          <button
            type="button"
            onClick={saveSale}
            disabled={loading}
            className="flex-1 rounded-lg bg-red-700 px-6 py-3 font-bold text-white shadow hover:bg-red-800 disabled:opacity-60"
          >
            {loading ? "Saving..." : "Save Banquet Sale"}
          </button>

          <button
            type="button"
            onClick={() => router.push("/dashboard")}
                className="w-full rounded-lg border border-gray-300 bg-gray-100 px-3 py-2.5 text-gray-900"
          >
            Cancel
          </button>
        </div>

      </div>
    </main>
  );
}


