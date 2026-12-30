"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";

type RoomPost = {
  room_bill_no: string;
  room_no: string;
  amount: string;
};

const outlets = ["Zaika", "Sky Lounge", "Parcel", "Room Service"];

const money = (value: number) =>
  Number(value || 0).toFixed(2);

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

  if (carry) digits.unshift("1");

  return prefix + digits.join("");
}

export default function RestaurantSalePage() {
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [message, setMessage] = useState("");

  const [saleDate, setSaleDate] = useState("");
  const [billNo, setBillNo] = useState("1");
  const [outlet, setOutlet] = useState("Zaika");
  const [serviceRoomNo, setServiceRoomNo] = useState("");

  const [billAmount, setBillAmount] = useState("");
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [upi, setUpi] = useState("");
  const [neft, setNeft] = useState("");
  const [dues, setDues] = useState("");
  const [roomPost, setRoomPost] = useState("");
  const [nc, setNc] = useState("");

  const [roomPosts, setRoomPosts] = useState<RoomPost[]>([]);
  const [roomBillNo, setRoomBillNo] = useState("");
  const [roomNo, setRoomNo] = useState("");
  const [roomPostAmount, setRoomPostAmount] = useState("");

  const number = (value: string) => Number(value || 0);

  const gst = useMemo(
    () => number(billAmount) * 0.05,
    [billAmount]
  );

  const totalSaleAmount = useMemo(
    () => number(billAmount) + gst,
    [billAmount, gst]
  );

  const roomPostTotal = useMemo(
    () =>
      roomPosts.reduce(
        (sum, item) => sum + number(item.amount),
        0
      ),
    [roomPosts]
  );

  const paymentTotal = useMemo(
    () =>
      outlet === "Room Service"
        ? totalSaleAmount
        : number(cash) +
          number(card) +
          number(upi) +
          number(neft) +
          number(dues) +
          number(roomPost) +
          number(nc),
    [outlet, totalSaleAmount, cash, card, upi, neft, dues, roomPost, nc]
  );

  const balance = totalSaleAmount - paymentTotal;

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
      )
        .toISOString()
        .slice(0, 10);

      setSaleDate(localDate);

      const { data } = await supabase
        .from("restaurant_sales")
        .select("bill_no")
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

  function addRoomPost() {
    setMessage("");

    const amount = number(roomPostAmount);
    const target = number(roomPost);

    if (!roomPost || target <= 0) {
      setMessage("Pehle Room Post ki total amount enter kijiye.");
      return;
    }

    if (!roomBillNo.trim() || !roomNo.trim() || amount <= 0) {
      setMessage("Room Bill No, Room No aur Amount fill kijiye.");
      return;
    }

    if (roomPostTotal + amount > target + 0.001) {
      setMessage("Room Post entries ki amount total Room Post se zyada nahi ho sakti.");
      return;
    }

    setRoomPosts((previous) => [
      ...previous,
      {
        room_bill_no: roomBillNo.trim(),
        room_no: roomNo.trim(),
        amount: money(amount),
      },
    ]);

    setRoomBillNo("");
    setRoomNo("");
    setRoomPostAmount("");
  }

  function removeRoomPost(index: number) {
    setRoomPosts((previous) =>
      previous.filter((_, i) => i !== index)
    );
  }

  async function saveSale() {
    setMessage("");

    if (!saleDate || !outlet || !billNo.trim()) {
      setMessage("Date, Outlet aur Bill No zaroori hain.");
      return;
    }

    if (number(billAmount) <= 0) {
      setMessage("Bill Amount enter kijiye.");
      return;
    }

    if (outlet === "Room Service" && !serviceRoomNo.trim()) {
      setMessage("Room Service ke liye Room Number enter kijiye.");
      return;
    }

    if (number(roomPost) < 0 || number(nc) < 0) {
      setMessage("Amount negative nahi ho sakta.");
      return;
    }

    if (Math.abs(roomPostTotal - number(roomPost)) > 0.01) {
      setMessage("Room Post ki entered amount aur Room Post entries ka total barabar hona chahiye.");
      return;
    }

    if (roomPostTotal > 0 && roomPosts.length === 0) {
      setMessage("Room Post ki details add kijiye.");
      return;
    }

    if (balance < -0.01) {
      setMessage("Payment total, Total Sale Amount se zyada hai.");
      return;
    }

    if (Math.abs(balance) > 0.01) {
      setMessage("Abhi Rs. " + money(balance) + " ka balance baaki hai. Payment details check kijiye.");
      return;
    }

    setLoading(true);

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError || !authData.user) {
        throw new Error("Login session nahi mila. Dobara login kijiye.");
      }

      const { data: sale, error: saleError } = await supabase
        .from("restaurant_sales")
        .insert({
          bill_no: billNo.trim(),
          sale_date: saleDate,
          outlet,
          room_no: outlet === "Room Service" ? serviceRoomNo.trim() : null,
          bill_amount: number(billAmount),
          gst: Number(gst.toFixed(2)),
          total_sale_amount: Number(totalSaleAmount.toFixed(2)),
          room_post: number(roomPost),
          nc: number(nc),
          balance: Number(balance.toFixed(2)),
          created_by: authData.user.id,
        })
        .select("id")
        .single();

      if (saleError) throw saleError;

      const pendingFoodRows: {
        source_type: "room_service" | "room_post";
        source_id: string;
        sale_date: string;
        room_no: string;
        amount: number;
      }[] = [];

      if (outlet === "Room Service") {
        pendingFoodRows.push({
          source_type: "room_service",
          source_id: sale.id,
          sale_date: saleDate,
          room_no: serviceRoomNo.trim(),
          amount: Number(totalSaleAmount.toFixed(2)),
        });
      }

      if (roomPosts.length > 0) {
        const roomPostRows = roomPosts.map((item) => ({
          restaurant_sale_id: sale.id,
          room_bill_no: item.room_bill_no,
          room_no: item.room_no,
          amount: number(item.amount),
        }));

        const { data: savedRoomPosts, error } = await supabase
          .from("restaurant_room_posts")
          .insert(roomPostRows)
          .select("id, room_no, amount");

        if (error) {
          throw new Error(
            "Sale save ho gayi, lekin Room Post details save nahi hui: " +
              error.message
          );
        }

        (savedRoomPosts || []).forEach((item) => {
          pendingFoodRows.push({
            source_type: "room_post",
            source_id: item.id,
            sale_date: saleDate,
            room_no: item.room_no,
            amount: Number(item.amount),
          });
        });
      }

      if (pendingFoodRows.length > 0) {
        const { error } = await supabase
          .from("room_food_bills")
          .insert(pendingFoodRows);

        if (error) {
          throw new Error(
            "Restaurant Sale save ho gayi, lekin Room Food Bill pending entry save nahi hui: " +
              error.message
          );
        }
      }

      const paymentRows = (outlet === "Room Service" ? [] : [
        { payment_mode: "cash", amount: number(cash) },
        { payment_mode: "card", amount: number(card) },
        { payment_mode: "upi", amount: number(upi) },
        { payment_mode: "neft", amount: number(neft) },
        { payment_mode: "dues", amount: number(dues) },
        { payment_mode: "nc", amount: number(nc) },
      ])
        .filter((item) => item.amount > 0)
        .map((item) => ({
          sale_category: "restaurant",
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

      setMessage("Restaurant Sale successfully save ho gayi.");

      setBillNo(incrementBillNo(billNo));
      setBillAmount("");
      setCash("");
      setCard("");
      setUpi("");
      setNeft("");
      setDues("");
      setRoomPost("");
      setNc("");
      setRoomPosts([]);
      setRoomBillNo("");
      setRoomNo("");
      setRoomPostAmount("");

    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Sale save nahi ho saki.";

      setMessage(errorMessage);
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
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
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
              Restaurant Sale Entry
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              Hotel Vaibhav \u2013 Restaurant Sales
            </p>
          </div>

          <button
            onClick={() => router.push("/dashboard")}
            className="rounded-lg border border-red-600 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
          >
            Dashboard
          </button>
        </div>

        <div className="space-y-5">

          {/* BASIC DETAILS */}
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="mb-4 border-b pb-3 text-lg font-bold text-gray-800">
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
                <label className={labelClass}>Outlet</label>
                <select
                  value={outlet}
                  onChange={(e) => setOutlet(e.target.value)}
                  className={inputClass}
                >
                  {outlets.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              {outlet === "Room Service" && (
                <div>
                  <label className={labelClass}>Room Number</label>
                  <input
                    value={serviceRoomNo}
                    onChange={(e) => setServiceRoomNo(e.target.value)}
                    className={inputClass}
                    placeholder="Enter Room Number"
                  />
                </div>
              )}

            </div>
          </section>

          {/* BILL AMOUNT */}
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="mb-4 border-b pb-3 text-lg font-bold text-gray-800">
              Bill Calculation
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

              <div>
                <label className={labelClass}>Bill Amount (Rs.)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={billAmount}
                  onChange={(e) => setBillAmount(e.target.value)}
                  className={inputClass}
                  placeholder="Enter Bill Amount"
                />
              </div>

              <div>
                <label className={labelClass}>GST 5% (Rs.)</label>
                <input
                  value={money(gst)}
                  readOnly
                  className={`${inputClass} bg-gray-100`}
                />
              </div>

              <div>
                <label className={labelClass}>Total Sale Amount (Rs.)</label>
                <input
                  value={money(totalSaleAmount)}
                  readOnly
                  className={`${inputClass} bg-red-50 font-bold text-red-700`}
                />
              </div>

            </div>
          </section>

          {/* PAYMENT DETAILS */}
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="mb-4 border-b pb-3 text-lg font-bold text-gray-800">
              Payment Details
            </h2>

            {outlet === "Room Service" ? (
              <div className="rounded-lg bg-amber-50 p-4 text-sm font-semibold text-amber-800">
                Ye amount Room Food Bill mein pending rahega. Room Checkout ke samay actual payment mode mein settle hoga.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

                {[
                  { label: "Cash (Rs.)", value: cash, setter: setCash },
                  { label: "Card (Rs.)", value: card, setter: setCard },
                  { label: "UPI (Rs.)", value: upi, setter: setUpi },
                  { label: "NEFT (Rs.)", value: neft, setter: setNeft },
                  { label: "Dues (Rs.)", value: dues, setter: setDues },
                  { label: "Room Post (Rs.)", value: roomPost, setter: setRoomPost },
                  { label: "NC (Rs.)", value: nc, setter: setNc },
                ].map((item) => (
                  <div key={item.label}>
                    <label className={labelClass}>{item.label}</label>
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
            )}

            {/* ROOM POST SUBFORM */}
            {number(roomPost) > 0 && (
              <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4">

                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-red-800">
                    Room Post Details
                  </h3>

                  <span className="text-sm font-semibold text-gray-700">
                    Added: Rs.{money(roomPostTotal)} / Rs.{money(number(roomPost))}
                  </span>
                </div>

                {roomPostTotal + 0.001 < number(roomPost) && (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

                      <div>
                        <label className={labelClass}>Room Bill No</label>
                        <input
                          value={roomBillNo}
                          onChange={(e) => setRoomBillNo(e.target.value)}
                          className={inputClass}
                          placeholder="Bill No"
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Room No</label>
                        <input
                          value={roomNo}
                          onChange={(e) => setRoomNo(e.target.value)}
                          className={inputClass}
                          placeholder="Room No"
                        />
                      </div>

                      <div>
                        <label className={labelClass}>Amount (Rs.)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={roomPostAmount}
                          onChange={(e) => setRoomPostAmount(e.target.value)}
                          className={inputClass}
                          placeholder="Amount"
                        />
                      </div>

                    </div>

                    <button
                      type="button"
                      onClick={addRoomPost}
                      className="mt-3 rounded-lg bg-red-700 px-5 py-2.5 font-semibold text-white hover:bg-red-800"
                    >
                      + Add Room Post
                    </button>
                  </>
                )}

                {roomPosts.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-gray-200 bg-white">
                    <table className="w-full min-w-[500px] text-left text-sm">
                      <thead className="bg-gray-100">
                        <tr>
                          <th className="p-3">Bill No</th>
                          <th className="p-3">Room No</th>
                          <th className="p-3 text-right">Amount</th>
                          <th className="p-3 text-center">Action</th>
                        </tr>
                      </thead>

                      <tbody>
                        {roomPosts.map((item, index) => (
                          <tr key={index} className="border-t">
                            <td className="p-3">{item.room_bill_no}</td>
                            <td className="p-3">{item.room_no}</td>
                            <td className="p-3 text-right">
                              Rs.{money(number(item.amount))}
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => removeRoomPost(index)}
                                className="font-semibold text-red-600 hover:underline"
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

                {Math.abs(roomPostTotal - number(roomPost)) <= 0.01 && (
                  <p className="mt-3 text-sm font-semibold text-green-700">
                    Room Post amount complete.
                  </p>
                )}

              </div>
            )}

            {/* TOTALS */}
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">

              <div className="rounded-lg bg-gray-100 p-4">
                <p className="text-sm text-gray-600">
                  Total Payment
                </p>
                <p className="mt-1 text-xl font-bold text-gray-900">
                  Rs.{money(paymentTotal)}
                </p>
              </div>

              <div className={`rounded-lg p-4 ${Math.abs(balance) <= 0.01 ? "bg-green-100" : "bg-red-100"}`}>
                <p className="text-sm text-gray-700">
                  Balance
                </p>
                <p className={`mt-1 text-xl font-bold ${Math.abs(balance) <= 0.01 ? "text-green-700" : "text-red-700"}`}>
                  Rs.{money(balance)}
                </p>
              </div>

            </div>
          </section>

          {/* MESSAGE */}
          {message && (
            <div className={`rounded-lg p-3 text-sm font-semibold ${
              message.includes("successfully")
                ? "bg-green-100 text-green-800"
                : "bg-red-100 text-red-800"
            }`}>
              {message}
            </div>
          )}

          {/* SAVE */}
          <div className="flex flex-wrap gap-3 pb-8">

            <button
              type="button"
              onClick={saveSale}
              disabled={loading}
              className="flex-1 rounded-lg bg-red-700 px-6 py-3 font-bold text-white shadow hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Saving..." : "Save Restaurant Sale"}
            </button>

            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="rounded-lg border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-700 hover:bg-gray-100"
            >
              Cancel
            </button>

          </div>

        </div>
      </div>
    </main>
  );
}












