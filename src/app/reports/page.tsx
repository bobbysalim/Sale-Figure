"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import * as XLSX from "xlsx-js-style";

type Bill = {
  id: string;
  category: string;
  date: string;
  billNo: string;
  outlet: string;
  company: string;
  guest: string;
  total: number;
  gst: number;
  payments: Record<string, number>;
  roomPost: number;
  nc: number;
};

const MODES = ["Cash", "Card", "UPI", "NEFT", "Dues", "Room Post", "NC"];
const OUTLETS = [
  "Room",
  "Zaika",
  "Sky Lounge",
  "Parcel",
  "Room Service",
  "Banquet Taxable",
  "Banquet Non-Taxable",
];

const money = (value: number) =>
  Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const dateValue = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

export default function ReportsPage() {
  const [report, setReport] = useState("payment");
  const [fromDate, setFromDate] = useState("");
const [toDate, setToDate] = useState("");
  const [outlet, setOutlet] = useState("All");
  const [mode, setMode] = useState("All");
  const [companyFilter, setCompanyFilter] = useState("");
  const [bills, setBills] = useState<Bill[]>([]);
  const [duesReceived, setDuesReceived] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [canExport, setCanExport] = useState(false);

  useEffect(() => {
  const today = new Date();

  setFromDate(dateValue(new Date(today.getFullYear(), 0, 1)));
  setToDate(dateValue(today));

  loadReports();
}, []);

  async function loadReports() {
    setLoading(true);
    setError("");

    try {
      const { data: auth } = await supabase.auth.getUser();

      if (!auth.user) {
        window.location.href = "/login";
        return;
      }

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("role,is_active")
        .eq("id", auth.user.id)
        .single();

      if (!profile?.is_active) {
        await supabase.auth.signOut();
        window.location.href = "/login";
        return;
      }

      const { data: permission } = await supabase
        .from("user_permissions")
        .select("can_view,can_download_report")
        .eq("user_id", auth.user.id)
        .maybeSingle();

      const admin = profile.role === "admin";
      setCanExport(admin || !!permission?.can_download_report);

      if (!admin && !permission?.can_view && !permission?.can_download_report) {
        setError("Aapko Reports dekhne ki permission nahi hai.");
        setLoading(false);
        return;
      }

      const [
        roomResult,
        restaurantResult,
        banquetResult,
        paymentResult,
        roomPostResult,
        itemResult,
        receivedResult,
      ] = await Promise.all([
        supabase.from("room_sales").select("*"),
        supabase.from("restaurant_sales").select("*"),
        supabase.from("banquet_sales").select("*"),
        supabase.from("sale_payments").select("*"),
        supabase.from("restaurant_room_posts").select("*"),
        supabase.from("banquet_items").select("*"),
        supabase.from("dues_received").select("*"),
      ]);

      const results = [
        roomResult,
        restaurantResult,
        banquetResult,
        paymentResult,
        roomPostResult,
        itemResult,
        receivedResult,
      ];

      const failed = results.find((r) => r.error);
      if (failed?.error) throw failed.error;

      const payments = paymentResult.data || [];
      const roomPosts = roomPostResult.data || [];

      function paymentMap(category: string, id: string) {
        const map: Record<string, number> = {};
        payments
          .filter(
            (p: any) =>
              p.sale_category === category && p.sale_id === id
          )
          .forEach((p: any) => {
            const key = String(p.payment_mode).toUpperCase();
            map[key] = (map[key] || 0) + Number(p.amount || 0);
          });
        return map;
      }

      const roomBills: Bill[] = (roomResult.data || []).map((r: any) => ({
        id: r.id,
        category: "room",
        date: r.sale_date,
        billNo: r.bill_no || "",
        outlet: "Room",
        company: r.company_name || "",
        guest: r.guest_name || "",
        total: Number(r.total_bill || 0),
        gst: Number(r.gst || 0),
        payments: paymentMap("room", r.id),
        roomPost: 0,
        nc: 0,
      }));

      const restaurantBills: Bill[] = (restaurantResult.data || []).map(
        (r: any) => ({
          id: r.id,
          category: "restaurant",
          date: r.sale_date,
          billNo: r.bill_no || "",
          outlet: r.outlet || "",
          company: r.company_name || "",
          guest: r.guest_name || "",
          total: Number(r.total_sale_amount || 0),
          gst: Number(r.gst || 0),
          payments: paymentMap("restaurant", r.id),
          roomPost: Number(r.room_post || 0),
          nc: Number(r.nc || 0),
        })
      );

      const banquetBills: Bill[] = (banquetResult.data || []).map(
        (r: any) => ({
          id: r.id,
          category: "banquet",
          date: r.sale_date,
          billNo: r.bill_no || "Non-Taxable",
          outlet:
            r.sale_type === "taxable"
              ? "Banquet Taxable"
              : "Banquet Non-Taxable",
          company: r.company_name || "",
          guest: r.guest_name || "",
          total: Number(r.total_bill || 0),
          gst: Number(r.gst || 0),
          payments: paymentMap("banquet", r.id),
          roomPost: 0,
          nc: 0,
        })
      );

      setBills([...roomBills, ...restaurantBills, ...banquetBills]);
      setDuesReceived(receivedResult.data || []);
    } catch (e: any) {
      setError(e.message || "Reports load nahi ho paayi.");
    } finally {
      setLoading(false);
    }
  }

  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      if (fromDate && b.date < fromDate) return false;
      if (toDate && b.date > toDate) return false;
      if (outlet !== "All" && b.outlet !== outlet) return false;

      if (
        companyFilter &&
        !`${b.company} ${b.guest}`.toLowerCase().includes(companyFilter.toLowerCase())
      ) {
        return false;
      }

      return true;
    });
  }, [bills, fromDate, toDate, outlet, companyFilter]);

  const filteredReceived = useMemo(() => {
    return duesReceived.filter((r: any) => {
      if (fromDate && r.received_date < fromDate) return false;
      if (toDate && r.received_date > toDate) return false;

      if (
        companyFilter &&
        !`${r.guest_name || ""}`.toLowerCase().includes(companyFilter.toLowerCase())
      ) {
        return false;
      }

      return true;
    });
  }, [duesReceived, fromDate, toDate, companyFilter]);

  function amountFor(b: Bill, selectedMode: string) {
    if (selectedMode === "Room Post") return b.roomPost;
    if (selectedMode === "NC") {
      return b.payments.NC || b.nc || 0;
    }
    return b.payments[selectedMode.toUpperCase()] || 0;
  }

  function receivedFor(b: Bill) {
    return (
      (b.payments.CASH || 0) +
      (b.payments.CARD || 0) +
      (b.payments.UPI || 0) +
      (b.payments.NEFT || 0)
    );
  }

  function pendingFor(b: Bill) {
    const received = duesReceived
      .filter(
        (r: any) =>
          r.sale_category === b.category && r.sale_id === b.id
      )
      .reduce((sum: number, r: any) => sum + Number(r.amount || 0), 0);

    return Math.max(0, (b.payments.DUES || 0) - received);
  }

  function exportExcel() {
    if (!canExport) {
      alert("Aapko Report Download karne ki permission nahi hai.");
      return;
    }

    let headers: string[] = [];
    let rows: any[][] = [];

    if (report === "payment") {
      headers = ["Date", "Bill No", "Outlet", "Company", "Payment Mode", "Amount"];

      rows = filteredBills.flatMap((b) =>
        MODES.filter((m) => mode === "All" || mode === m)
          .map((m) => [b.date, b.billNo, b.outlet, b.company, m, amountFor(b, m)])
          .filter((row) => Number(row[5]) !== 0)
      );
    }

    if (report === "dues") {
      headers = [
        "Date",
        "Bill No",
        "Guest / Company",
        "Outlet",
        "Total Bill",
        "Received Amount",
        "Pending Dues",
      ];

      rows = filteredBills
        .filter((b) => pendingFor(b) > 0)
        .map((b) => [
          b.date,
          b.billNo,
          b.company || b.guest,
          b.outlet,
          b.total,
          b.total - (b.payments.DUES || 0),
          pendingFor(b),
        ]);
    }

    if (report === "company") {
      headers = [
        "Company",
        "Bill No",
        "Date",
        "Outlet",
        "Bill Amount",
        "GST",
        "Cash",
        "Card",
        "UPI",
        "NEFT",
        "Dues",
        "Outstanding Dues",
      ];

      rows = filteredBills.map((b) => [
        b.company || b.guest,
        b.billNo,
        b.date,
        b.outlet,
        b.total,
        b.gst,
        b.payments.CASH || 0,
        b.payments.CARD || 0,
        b.payments.UPI || 0,
        b.payments.NEFT || 0,
        b.payments.DUES || 0,
        pendingFor(b),
      ]);
    }

    if (report === "received") {
      headers = [
        "Received Date",
        "Guest / Company",
        "Original Bill No",
        "Outlet",
        "Received Amount",
        "Payment Mode",
        "Remarks",
      ];

      rows = filteredReceived.map((r: any) => {
        const bill = bills.find(
          (b) => b.id === r.sale_id && b.category === r.sale_category
        );

        return [
          r.received_date,
          r.guest_name || bill?.company || bill?.guest || "",
          bill?.billNo || "",
          bill?.outlet || "",
          r.amount,
          r.payment_mode,
          r.remarks || "",
        ];
      });
    }

    if (report === "outlet") {
  headers = [
    "Outlet",
    "Sale",
    "GST",
    "Cash",
    "Card",
    "UPI",
    "NEFT",
    "Dues",
    "NC",
    "Room Post",
  ];

  rows = OUTLETS.map((name) => {
    const list = filteredBills.filter((b) => b.outlet === name);
    const sum = (fn: (b: Bill) => number) =>
      list.reduce((total, b) => total + fn(b), 0);

    return [
      name,
      sum((b) => b.total),
      sum((b) => b.gst),
      sum((b) => b.payments.CASH || 0),
      sum((b) => b.payments.CARD || 0),
      sum((b) => b.payments.UPI || 0),
      sum((b) => b.payments.NEFT || 0),
      sum((b) => b.payments.DUES || 0),
      sum((b) => b.payments.NC || b.nc || 0),
      sum((b) => b.roomPost),
    ];
  });
}
    

        const worksheet = XLSX.utils.aoa_to_sheet([
      headers,
      ...rows,
    ]);

    // Column width automatically set
    worksheet["!cols"] = headers.map((header, index) => {
      const maxLength = Math.max(
        String(header).length,
        ...rows.map((row) => String(row[index] ?? "").length)
      );

      return { wch: Math.min(maxLength + 4, 35) };
    });

    // Header filter
    worksheet["!autofilter"] = {
      ref: worksheet["!ref"] || "A1",
    };
        // Professional Excel Formatting

    const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");

    for (let R = range.s.r; R <= range.e.r; R++) {
      for (let C = range.s.c; C <= range.e.c; C++) {
        const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
        const cell = worksheet[cellAddress];

        if (!cell) continue;

        // Header Formatting
        if (R === 0) {
          cell.s = {
            fill: {
              patternType: "solid",
              fgColor: { rgb: "B91C1C" },
            },
            font: {
              bold: true,
              color: { rgb: "FFFFFF" },
              sz: 11,
            },
            alignment: {
              horizontal: "center",
              vertical: "center",
              wrapText: true,
            },
            border: {
              top: { style: "thin", color: { rgb: "991B1B" } },
              bottom: { style: "thin", color: { rgb: "991B1B" } },
              left: { style: "thin", color: { rgb: "FFFFFF" } },
              right: { style: "thin", color: { rgb: "FFFFFF" } },
            },
          };
        } else {
          const header = String(headers[C] || "").toLowerCase();

          const isAmount =
            /sale|amount|gst|cash|card|upi|neft|dues|received|pending|room post|^nc$/.test(header);

          cell.s = {
            font: {
              name: "Arial",
              sz: 10,
              color: { rgb: "222222" },
            },
            alignment: {
              vertical: "center",
              horizontal: isAmount ? "right" : "left",
            },
            border: {
              bottom: { style: "thin", color: { rgb: "DDDDDD" } },
              left: { style: "thin", color: { rgb: "EEEEEE" } },
              right: { style: "thin", color: { rgb: "EEEEEE" } },
            },
            ...(isAmount && typeof cell.v === "number"
              ? { numFmt: '"₹"#,##,##0.00' }
              : {}),
          };
        }
      }
    }

    worksheet["!rows"] = [
      { hpt: 28 },
      ...Array.from({ length: Math.max(0, range.e.r) }, () => ({ hpt: 22 })),
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      "SALE REPORT"
    );

    XLSX.writeFile(
      workbook,
      `SALE-FIGURE-${report}-${fromDate}-to-${toDate}.xlsx`
    );
  }

  const totalSale = filteredBills.reduce((s, b) => s + b.total, 0);

  const tabs = [
    ["payment", "Mode of Payment"],
    ["dues", "Total Dues"],
    ["company", "Company-wise"],
    ["received", "Dues Received"],
    ["outlet", "Outlet-wise"],
  ];

  return (
    <main className="min-h-screen bg-gray-100 p-4 md:p-7">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-red-700">Reports</h1>
            <p className="mt-1 text-sm text-gray-600">HOTEL VAIBHAV - Hotel Sales Reports</p>
          </div>

          <button
            onClick={() => (window.location.href = "/dashboard")}
            className="rounded-lg border border-red-200 bg-white px-5 py-2 font-semibold text-red-700"
          >
            ← Dashboard
          </button>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setReport(key)}
              className={`rounded-xl border p-3 text-sm font-bold shadow-sm ${
                report === key
                  ? "border-red-700 bg-red-700 text-white"
                  : "border-gray-200 bg-white text-gray-700 hover:border-red-400"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="mb-5 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 font-bold text-gray-800">Report Filters</h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-sm font-semibold text-gray-700">
              From Date
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>

            <label className="text-sm font-semibold text-gray-700">
              To Date
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              />
            </label>

            <label className="text-sm font-semibold text-gray-700">
              Outlet
              <select
                value={outlet}
                onChange={(e) => setOutlet(e.target.value)}
                className="mt-1 w-full rounded-lg border p-2"
              >
                <option>All</option>
                {OUTLETS.map((o) => <option key={o}>{o}</option>)}
              </select>
            </label>

            {report === "payment" && (
              <label className="text-sm font-semibold text-gray-700">
                Payment Mode
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value)}
                  className="mt-1 w-full rounded-lg border p-2"
                >
                  <option>All</option>
                  {MODES.map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
            )}

            {(report === "company" || report === "dues" || report === "received") && (
              <label className="text-sm font-semibold text-gray-700">
                Company / Guest
                <input
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  placeholder="Search name..."
                  className="mt-1 w-full rounded-lg border p-2"
                />
              </label>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-600">
              Records: <b>{filteredBills.length}</b>
              {" | "}Total Sale: <b>₹{money(totalSale)}</b>
            </p>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  setFromDate(dateValue(new Date(new Date().getFullYear(), 0, 1)));
                  setToDate(dateValue(new Date()));
                  setOutlet("All");
                  setMode("All");
                  setCompanyFilter("");
                }}
                className="rounded-lg border px-4 py-2 text-sm font-semibold text-gray-700"
              >
                Reset
              </button>

              <button
                onClick={exportExcel}
                disabled={!canExport}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-400"
              >
                Export to Excel
              </button>
            </div>
          </div>
        </section>

        {loading ? (
          <div className="rounded-xl bg-white p-10 text-center font-semibold text-gray-600">
            Reports load ho rahi hain...
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-white p-6 text-center font-semibold text-red-700">
            {error}
          </div>
        ) : (
          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              {report === "payment" && (
                <table className="w-full text-left text-sm">
                  <thead className="bg-red-700 text-white">
                    <tr>
                      {["Date", "Bill No", "Outlet", "Company", "Payment Mode", "Amount"].map((h) => (
                        <th key={h} className="whitespace-nowrap p-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBills.flatMap((b) =>
                      MODES.filter((m) => mode === "All" || mode === m)
                        .filter((m) => amountFor(b, m) !== 0)
                        .map((m) => (
                          <tr key={`${b.id}-${m}`} className="border-b hover:bg-red-50">
                            <td className="p-3">{b.date}</td>
                            <td className="p-3">
                              <button className="font-bold text-red-700 underline" onClick={() => setSelectedBill(b)}>
                                {b.billNo}
                              </button>
                            </td>
                            <td className="p-3">{b.outlet}</td>
                            <td className="p-3">{b.company || b.guest}</td>
                            <td className="p-3">{m}</td>
                            <td className="p-3 font-semibold">₹{money(amountFor(b, m))}</td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              )}

              {report === "dues" && (
                <table className="w-full text-left text-sm">
                  <thead className="bg-red-700 text-white">
                    <tr>
                      {["Date", "Bill No", "Guest / Company", "Outlet", "Total Bill", "Received Amount", "Pending Dues"].map((h) => (
                        <th key={h} className="whitespace-nowrap p-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBills.filter((b) => pendingFor(b) > 0).map((b) => (
                      <tr key={b.id} className="border-b hover:bg-red-50">
                        <td className="p-3">{b.date}</td>
                        <td className="p-3">
                          <button className="font-bold text-red-700 underline" onClick={() => setSelectedBill(b)}>{b.billNo}</button>
                        </td>
                        <td className="p-3">{b.company || b.guest}</td>
                        <td className="p-3">{b.outlet}</td>
                        <td className="p-3">₹{money(b.total)}</td>
                        <td className="p-3">₹{money(b.total - (b.payments.DUES || 0))}</td>
                        <td className="p-3 font-bold text-red-700">₹{money(pendingFor(b))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {report === "company" && (
                <table className="w-full text-left text-sm">
                  <thead className="bg-red-700 text-white">
                    <tr>
                      {["Company", "Bill No", "Date", "Outlet", "Bill Amount", "GST", "Cash", "Card", "UPI", "NEFT", "Dues", "Outstanding"].map((h) => (
                        <th key={h} className="whitespace-nowrap p-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBills.map((b) => (
                      <tr key={b.id} className="border-b hover:bg-red-50">
                        <td className="p-3">{b.company || b.guest}</td>
                        <td className="p-3">
                          <button className="font-bold text-red-700 underline" onClick={() => setSelectedBill(b)}>{b.billNo}</button>
                        </td>
                        <td className="p-3">{b.date}</td>
                        <td className="p-3">{b.outlet}</td>
                        <td className="p-3">₹{money(b.total)}</td>
                        <td className="p-3">₹{money(b.gst)}</td>
                        {["CASH", "CARD", "UPI", "NEFT", "DUES"].map((m) => (
                          <td key={m} className="p-3">₹{money(b.payments[m] || 0)}</td>
                        ))}
                        <td className="p-3 font-bold text-red-700">₹{money(pendingFor(b))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {report === "received" && (
                <table className="w-full text-left text-sm">
                  <thead className="bg-red-700 text-white">
                    <tr>
                      {["Received Date", "Guest / Company", "Original Bill No", "Outlet", "Received Amount", "Payment Mode", "Remarks"].map((h) => (
                        <th key={h} className="whitespace-nowrap p-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReceived.map((r: any) => {
                      const b = bills.find((x) => x.id === r.sale_id && x.category === r.sale_category);
                      return (
                        <tr key={r.id} className="border-b hover:bg-red-50">
                          <td className="p-3">{r.received_date}</td>
                          <td className="p-3">{r.guest_name || b?.company || b?.guest || ""}</td>
                          <td className="p-3">{b?.billNo || ""}</td>
                          <td className="p-3">{b?.outlet || ""}</td>
                          <td className="p-3 font-semibold">₹{money(r.amount)}</td>
                          <td className="p-3">{r.payment_mode}</td>
                          <td className="p-3">{r.remarks || ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {report === "outlet" && (
                <table className="w-full text-left text-sm">
                  <thead className="bg-red-700 text-white">
                    <tr>
                                            {["Outlet", "Sale", "GST", "Cash", "Card", "UPI", "NEFT", "Dues", "NC", "Room Post"].map((h) => (
                        <th key={h} className="whitespace-nowrap p-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {OUTLETS.map((name) => {
                      const list = filteredBills.filter((b) => b.outlet === name);
                      const sum = (fn: (b: Bill) => number) => list.reduce((s, b) => s + fn(b), 0);
                      return (
                        <tr key={name} className="border-b hover:bg-red-50">
                          <td className="p-3 font-bold">{name}</td>
                          <td className="p-3">₹{money(sum((b) => b.total))}</td>
                          <td className="p-3">₹{money(sum((b) => b.gst))}</td>
                          {["CASH", "CARD", "UPI", "NEFT", "DUES"].map((m) => (
                            <td key={m} className="p-3">₹{money(sum((b) => b.payments[m] || 0))}</td>
                          ))}
                          <td className="p-3">₹{money(sum((b) => b.payments.NC || b.nc || 0))}</td>
                          <td className="p-3">₹{money(sum((b) => b.roomPost))}</td>
                        
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {selectedBill && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-bold text-red-700">Bill Details</h2>
                <button onClick={() => setSelectedBill(null)} className="text-2xl text-gray-500">×</button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <p><b>Bill No:</b> {selectedBill.billNo}</p>
                <p><b>Date:</b> {selectedBill.date}</p>
                <p><b>Outlet:</b> {selectedBill.outlet}</p>
                <p><b>Company:</b> {selectedBill.company || selectedBill.guest}</p>
                <p><b>Total Bill:</b> ₹{money(selectedBill.total)}</p>
                <p><b>GST:</b> ₹{money(selectedBill.gst)}</p>
                {MODES.map((m) => (
                  <p key={m}><b>{m}:</b> ₹{money(amountFor(selectedBill, m))}</p>
                ))}
                <p className="col-span-2 font-bold text-red-700">
                  Pending Dues: ₹{money(pendingFor(selectedBill))}
                </p>
              </div>

              <button
                onClick={() => setSelectedBill(null)}
                className="mt-5 w-full rounded-lg bg-red-700 p-2 font-bold text-white"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}