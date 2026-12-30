
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Sale = {
  id: string;
  bill_no: string | null;
  sale_date: string;
  category: string;
  label: string;
  total: number;
  gst: number;
  guest: string;
  company: string;
  roomPost: number;
};

type Payment = {
  sale_category: string;
  sale_id: string;
  payment_mode: string;
  amount: number;
};

type RoomPostDetail = {
  restaurant_sale_id: string;
  room_bill_no: string;
  room_no: string;
  amount: number;
};

type DuesBill = {
  id: string;
  category: string;
  sale_date: string;
  bill_no: string | null;
  outlet: string;
  company: string;
  guest: string;
  originalDues: number;
};

type RoomFoodBill = { sale_date: string; amount: number };

type ModeKey =
  | "cash"
  | "card"
  | "upi"
  | "neft"
  | "dues"
  | "nc"
  | "room_post"
  | "room_food_bill";

type Department = {
  label: string;
  category: string;
};

type DrillState = {
  level: "months" | "dates" | "departments" | "bills" | "room_posts";
  title: string;
  from: string;
  to: string;
  department?: Department;
  mode?: ModeKey;
};

const DEPARTMENTS: Department[] = [
  { label: "Room", category: "room" },
  { label: "Zaika", category: "Zaika" },
  { label: "Sky Lounge", category: "Sky Lounge" },
  { label: "Parcel", category: "Parcel" },
  { label: "Room Service", category: "Room Service" },
  { label: "Banquet Taxable", category: "banquet_taxable" },
  { label: "Banquet Non Taxable", category: "banquet_non_taxable" },
];

const DASHBOARD_MODES: { key: ModeKey; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "card", label: "Card" },
  { key: "upi", label: "UPI" },
  { key: "neft", label: "NEFT" },
  { key: "dues", label: "Dues" },
  { key: "nc", label: "NC" },
  { key: "room_food_bill", label: "Room Food Bill" },
];

const DEPARTMENT_MODES: { key: ModeKey; label: string }[] = [
  ...DASHBOARD_MODES.filter((mode) => mode.key !== "room_food_bill"),
  { key: "room_post", label: "Room Post" },
];

function money(value: number) {
  return Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getFinancialYearStart(date: string) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));

  return `${month >= 4 ? year : year - 1}-04-01`;
}

function getMonthName(month: string) {
  const names = [
    "January", "February", "March", "April",
    "May", "June", "July", "August",
    "September", "October", "November", "December",
  ];

  return names[Number(month.slice(5, 7)) - 1] + " " + month.slice(0, 4);
}

function displayDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}-${month}-${year}`;
}

function getCategory(sale: Sale, department: Department) {
  return (
    sale.category === department.category ||
    (sale.category === "restaurant" &&
      sale.label === department.category)
  );
}

export default function DashboardPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [canCreateUser, setCanCreateUser] = useState(false);
  const [canEnter, setCanEnter] = useState(false);
  const [canView, setCanView] = useState(false);
  const [loading, setLoading] = useState(true);

  const [today, setToday] = useState("");
  const [saleDate, setSaleDate] = useState("");
  const [sales, setSales] = useState<Sale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [duesReceived, setDuesReceived] = useState<any[]>([]);
  const [duesBills, setDuesBills] = useState<DuesBill[]>([]);
  const [roomPostDetails, setRoomPostDetails] = useState<RoomPostDetail[]>([]);
  const [roomFoodBills, setRoomFoodBills] = useState<RoomFoodBill[]>([]);

  const [dataLoading, setDataLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [drill, setDrill] = useState<DrillState | null>(null);
  const [duesDrill, setDuesDrill] = useState<"total" | "today" | "balance" | null>(null);

  const monthStart = saleDate ? `${saleDate.slice(0, 7)}-01` : "";
  const yearStart = saleDate ? getFinancialYearStart(saleDate) : "";

  useEffect(() => {
    async function loadDashboard() {
      try {
        const now = new Date();

        const currentDate = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, "0"),
          String(now.getDate()).padStart(2, "0"),
        ].join("-");

        setToday(currentDate);

        const yesterday = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() - 1
        );

        const previousDate = [
          yesterday.getFullYear(),
          String(yesterday.getMonth() + 1).padStart(2, "0"),
          String(yesterday.getDate()).padStart(2, "0"),
        ].join("-");

        setSaleDate(previousDate);

        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          router.replace("/login");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("user_profiles")
          .select("full_name, role, is_active")
          .eq("id", user.id)
          .single();

        if (profileError || !profile || !profile.is_active) {
          await supabase.auth.signOut();
          router.replace("/login");
          return;
        }

        const { data: permissions } = await supabase
          .from("user_permissions")
          .select("can_create_user, can_new_entry, can_view")
          .eq("user_id", user.id)
          .single();

        const isAdmin = profile.role === "admin";
        const viewAllowed = isAdmin || permissions?.can_view === true;

        setName(profile.full_name || user.email || "User");
        setRole(profile.role);
        setCanCreateUser(
          isAdmin || permissions?.can_create_user === true
        );
        setCanEnter(
          isAdmin || permissions?.can_new_entry === true
        );
        setCanView(viewAllowed);
        setLoading(false);

        if (!viewAllowed) {
          setDataLoading(false);
          return;
        }

        await loadSales(currentDate);
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Dashboard load nahi ho saka."
        );
        setLoading(false);
        setDataLoading(false);
      }
    }

    async function loadSales(currentDate: string) {
      setDataLoading(true);

      const fyStart = getFinancialYearStart(currentDate);

      const [
        roomResult,
        restaurantResult,
        banquetResult,
        paymentResult,
        roomPostResult,
        roomFoodResult,
        receivedResult,
        allRoomResult,
        allRestaurantResult,
        allBanquetResult,
      ] = await Promise.all([
        supabase
          .from("room_sales")
          .select("*")
          .gte("sale_date", fyStart)
          .lte("sale_date", currentDate),

        supabase
          .from("restaurant_sales")
          .select("*")
          .gte("sale_date", fyStart)
          .lte("sale_date", currentDate),

        supabase
          .from("banquet_sales")
          .select("*")
          .gte("sale_date", fyStart)
          .lte("sale_date", currentDate),

        supabase
          .from("sale_payments")
          .select("sale_category, sale_id, payment_mode, amount"),

        supabase
          .from("restaurant_room_posts")
          .select("restaurant_sale_id, room_bill_no, room_no, amount"),
        supabase
          .from("room_food_bills")
          .select("sale_date, amount")
          .eq("settled", false)
          .gte("sale_date", fyStart)
          .lte("sale_date", currentDate),
        supabase
          .from("dues_received")
          .select("sale_category, sale_id, received_date, amount, payment_mode, guest_name"),
        supabase.from("room_sales").select("*"),
        supabase.from("restaurant_sales").select("*"),
        supabase.from("banquet_sales").select("*"),
      ]);

      const error =
        roomResult.error ||
        restaurantResult.error ||
        banquetResult.error ||
        paymentResult.error ||
        roomPostResult.error ||
        roomFoodResult.error ||
        receivedResult.error ||
        allRoomResult.error ||
        allRestaurantResult.error ||
        allBanquetResult.error;

      if (error) {
        setErrorMessage(error.message);
        setDataLoading(false);
        return;
      }

      const roomSales: Sale[] = (roomResult.data || []).map((item) => ({
        id: item.id,
        bill_no: item.bill_no,
        sale_date: item.sale_date,
        category: "room",
        label: "Room",
        total: Number(item.total_bill || 0),
        gst: Number(item.gst || 0),
        guest: item.guest_name || "",
        company: item.company_name || "",
        roomPost: 0,
      }));

      const restaurantSales: Sale[] = (restaurantResult.data || []).map(
        (item) => ({
          id: item.id,
          bill_no: item.bill_no,
          sale_date: item.sale_date,
          category: "restaurant",
          label: item.outlet,
          total: Number(item.total_sale_amount || 0),
          gst: Number(item.gst || 0),
          guest: item.guest_name || "",
          company: item.company_name || "",
          roomPost: Number(item.room_post || 0),
        })
      );

      const banquetSales: Sale[] = (banquetResult.data || []).map(
        (item) => ({
          id: item.id,
          bill_no: item.bill_no,
          sale_date: item.sale_date,
          category:
            item.sale_type === "taxable"
              ? "banquet_taxable"
              : "banquet_non_taxable",
          label:
            item.sale_type === "taxable"
              ? "Banquet Taxable"
              : "Banquet Non Taxable",
          total: Number(item.total_bill || 0),
          gst: Number(item.gst || 0),
          guest: item.guest_name || "",
          company: item.company_name || "",
          roomPost: 0,
        })
      );

      const allDuesBills: DuesBill[] = [
        ...(allRoomResult.data || []).map((item) => ({
          id: item.id,
          category: "room",
          sale_date: item.sale_date,
          bill_no: item.bill_no,
          outlet: "Room",
          company: item.company_name || "",
          guest: item.guest_name || "",
          originalDues: (paymentResult.data || [])
            .filter((p) => p.sale_category === "room" && p.sale_id === item.id && p.payment_mode === "dues")
            .reduce((sum, p) => sum + Number(p.amount || 0), 0),
        })),
        ...(allRestaurantResult.data || []).map((item) => ({
          id: item.id,
          category: "restaurant",
          sale_date: item.sale_date,
          bill_no: item.bill_no,
          outlet: item.outlet || "Restaurant",
          company: item.company_name || "",
          guest: item.guest_name || "",
          originalDues: (paymentResult.data || [])
            .filter((p) => p.sale_category === "restaurant" && p.sale_id === item.id && p.payment_mode === "dues")
            .reduce((sum, p) => sum + Number(p.amount || 0), 0),
        })),
        ...(allBanquetResult.data || []).map((item) => ({
          id: item.id,
          category: "banquet",
          sale_date: item.sale_date,
          bill_no: item.bill_no,
          outlet: item.sale_type === "taxable" ? "Banquet Taxable" : "Banquet Non Taxable",
          company: item.company_name || "",
          guest: item.guest_name || "",
          originalDues: (paymentResult.data || [])
            .filter((p) => p.sale_category === "banquet" && p.sale_id === item.id && p.payment_mode === "dues")
            .reduce((sum, p) => sum + Number(p.amount || 0), 0),
        })),
      ].filter((bill) => bill.originalDues > 0);

      setDuesBills(allDuesBills);
      setSales([...roomSales, ...restaurantSales, ...banquetSales]);
      setPayments((paymentResult.data || []) as Payment[]);
      setDuesReceived(receivedResult.data || []);
      setRoomPostDetails((roomPostResult.data || []) as RoomPostDetail[]);
      setRoomFoodBills((roomFoodResult.data || []) as RoomFoodBill[]);
      setDataLoading(false);
    }

    loadDashboard();
  }, [router]);

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  function getPeriodSales(from: string, to: string) {
    return sales.filter(
      (sale) => sale.sale_date >= from && sale.sale_date <= to
    );
  }

  function getPeriodTotal(from: string, to: string) {
    return getPeriodSales(from, to).reduce(
      (sum, sale) => sum + sale.total,
      0
    );
  }

  function getModeTotal(from: string, to: string, mode: ModeKey) {
    if (mode === "room_food_bill") {
      return roomFoodBills
        .filter(
          (bill) => bill.sale_date >= from && bill.sale_date <= to
        )
        .reduce((sum, bill) => sum + Number(bill.amount || 0), 0);
    }

    const periodSales = getPeriodSales(from, to);
    const ids = new Set(periodSales.map((sale) => sale.id));

    return payments
      .filter(
        (payment) =>
          ids.has(payment.sale_id) &&
          payment.payment_mode === mode
      )
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  const totalDues = duesBills.reduce(
    (sum, bill) => sum + bill.originalDues,
    0
  );

  const totalDuesReceived = duesReceived.reduce(
    (sum, receipt) => sum + Number(receipt.amount || 0),
    0
  );

  const todayDuesReceived = duesReceived
    .filter((receipt) => receipt.received_date === today)
    .reduce((sum, receipt) => sum + Number(receipt.amount || 0), 0);

  const duesBalance = Math.max(0, totalDues - totalDuesReceived);

  const duesBillRows = duesBills.map((bill) => {
    const received = duesReceived
      .filter((r) => r.sale_category === bill.category && r.sale_id === bill.id)
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    return {
      ...bill,
      received,
      pending: Math.max(0, bill.originalDues - received),
    };
  });

  const todayReceiptRows = duesReceived.filter(
    (receipt) => receipt.received_date === today
  );

  function openToday() {
    setDrill({
      level: "departments",
      title: "Today Sale - Department Wise",
      from: saleDate,
      to: saleDate
    });
  }

  function openPTD() {
    setDrill({
      level: "dates",
      title: "PTD Sale - Date Wise",
      from: monthStart,
      to: saleDate
    });
  }

  function openYTD() {
    setDrill({
      level: "months",
      title: "YTD Sale - Month Wise",
      from: yearStart,
      to: saleDate
    });
  }

  function openDepartments(from: string, to: string, title: string) {
    setDrill({
      level: "departments",
      title: `${title} - Department Wise`,
      from,
      to,
    });
  }

  function openBills(
    department: Department,
    mode: ModeKey,
    from: string,
    to: string
  ) {
    setDrill({
      level: mode === "room_post" ? "room_posts" : "bills",
      title: `${department.label} - ${mode.toUpperCase()} Details`,
      from,
      to,
      department,
      mode,
    });
  }

  function getDepartmentModeTotal(
    department: Department,
    mode: ModeKey,
    from: string,
    to: string
  ) {
    const departmentSales = getPeriodSales(from, to).filter((sale) =>
      getCategory(sale, department)
    );

    if (mode === "room_post") {
      return departmentSales.reduce(
        (sum, sale) => sum + sale.roomPost,
        0
      );
    }

    const ids = new Set(departmentSales.map((sale) => sale.id));

    return payments
      .filter(
        (payment) =>
          ids.has(payment.sale_id) &&
          payment.payment_mode === mode
      )
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  }

  function getDepartmentRows(from: string, to: string) {
    return DEPARTMENTS.map((department) => ({
      department,
      values: DEPARTMENT_MODES.map((mode) => ({
        ...mode,
        amount: getDepartmentModeTotal(
          department,
          mode.key,
          from,
          to
        ),
      })),
    }));
  }

  function getDateRows(from: string, to: string) {
    const dates = [...new Set(
      getPeriodSales(from, to).map((sale) => sale.sale_date)
    )].sort();

    return dates.map((date) => ({
      date,
      total: getPeriodTotal(date, date),
    }));
  }

  function getMonthRows(from: string, to: string) {
    const months = [...new Set(
      getPeriodSales(from, to).map((sale) => sale.sale_date.slice(0, 7))
    )].sort();

    return months.map((month) => {
      const monthFrom = `${month}-01`;
      const lastDay = new Date(
        Number(month.slice(0, 4)),
        Number(month.slice(5, 7)),
        0
      ).getDate();

      const monthTo = `${month}-${String(lastDay).padStart(2, "0")}`;

      const actualTo = monthTo > to ? to : monthTo;

      return {
        month,
        from: monthFrom,
        to: actualTo,
        total: getPeriodTotal(monthFrom, actualTo),
      };
    });
  }

  function getBillRows() {
    if (!drill?.department || !drill.mode) return [];

    const departmentSales = getPeriodSales(
      drill.from,
      drill.to
    ).filter((sale) => getCategory(sale, drill.department!));

    const ids = new Set(departmentSales.map((sale) => sale.id));

    return payments
      .filter(
        (payment) =>
          ids.has(payment.sale_id) &&
          payment.payment_mode === drill.mode &&
          Number(payment.amount) > 0
      )
      .map((payment) => {
        const sale = departmentSales.find(
          (item) => item.id === payment.sale_id
        );

        return sale
          ? {
              sale,
              amount: Number(payment.amount),
            }
          : null;
      })
      .filter((item) => item !== null);
  }

  function getRoomPostRows() {
    if (!drill?.department) return [];

    const departmentSales = getPeriodSales(
      drill.from,
      drill.to
    ).filter((sale) => getCategory(sale, drill.department!));

    const ids = new Set(departmentSales.map((sale) => sale.id));

    return roomPostDetails
      .filter((item) => ids.has(item.restaurant_sale_id))
      .map((detail) => ({
        detail,
        sale: departmentSales.find(
          (sale) => sale.id === detail.restaurant_sale_id
        ),
      }))
      .filter((item) => item.sale !== undefined);
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-white text-red-700">
        Loading Dashboard...

    </main>
    );
  }

  const modules = [
    {
      name: "Room Sale",
      description: "Manage room billing and payments",
      icon: "\u{1F6CF}\uFE0F",
      active: canEnter,
      path: "/room-sale",
    },
    {
      name: "Restaurant Sale",
      description: "Manage restaurant and outlet sales",
      icon: "\u{1F37D}\uFE0F",
      active: canEnter,
      path: "/restaurant-sale",
    },
    {
      name: "Banquet Sale",
      description: "Manage banquet and event billing",
      icon: "\u{1F389}",
      active: canEnter,
      path: "/banquet-sale",
    },
    {
      
  name: "Reports",
  description: "View sales and payment reports",
  icon: "\u{1F4CA}",
  active: canView,
  path: "/reports",
},
    {
      name: "Dues Received",
      description: "Manage outstanding payments",
      icon: "\u{1F4B0}",
      active: canEnter && canView,
      path: "/dues-received",
    },
  ];

  const summaryCards = [
    {
      title: "Today Sale",
      total: getPeriodTotal(saleDate, saleDate),
      from: saleDate,
      to: saleDate,
      click: openToday,
    },
    {
      title: "PTD Sale",
      total: getPeriodTotal(monthStart, saleDate),
      from: monthStart,
      to: saleDate,
      click: openPTD,
    },
    {
      title: "YTD Sale",
      total: getPeriodTotal(yearStart, saleDate),
      from: yearStart,
      to: saleDate,
      click: openYTD,
    },
  ];

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="relative flex items-center justify-between bg-red-700 px-6 py-5 shadow-lg">
        <div>
          <h1 className="text-2xl font-extrabold tracking-wider text-white">
            HOTEL VAIBHAV
          </h1>
          <p className="text-xs text-red-100">
            HOTEL MANAGEMENT SYSTEM
          </p>
        </div>

        <button
          onClick={logout}
          className="rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-red-700 shadow hover:bg-red-50"
        >
          Logout
        </button>
      </header>

      <section className="p-5 md:p-8">
        <div className="mb-7 rounded-xl border border-red-100 bg-white p-5 shadow-sm">
          <h2 className="text-2xl font-bold text-red-800">
            Welcome, {name}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            Account Role:
            <span className="ml-2 font-bold text-red-700">
              {role.toUpperCase()}
            </span>
          </p>
        </div>

        <div className="mb-8">
          <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(520px,0.9fr)] xl:items-start">
            <div>
              <h2 className="mb-2 text-xl font-bold text-slate-800">
                Sales Summary
              </h2>
              <div className="h-1 w-16 rounded bg-red-600" />
            </div>

            <div>
              <h2 className="mb-2 text-xl font-bold text-slate-800">
                Dues Update
              </h2>
              <div className="mb-3 h-1 w-16 rounded bg-red-600" />
              {!canView ? (
                <div className="rounded-xl border border-red-100 bg-white p-3 text-sm text-red-700">
                  Aapke account ko Dues Update dekhne ki permission nahi hai.
                </div>
              ) : dataLoading ? (
                <div className="rounded-xl bg-white p-3 text-sm text-slate-500 shadow-sm">
                  Loading dues data...
                </div>
              ) : (
                <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-yellow-300 bg-yellow-50 shadow-sm">
                  {[
                    { key: "total" as const, title: "Total Dues", amount: totalDues },
                    { key: "today" as const, title: "Today Received", amount: todayDuesReceived },
                    { key: "balance" as const, title: "Balance", amount: duesBalance },
                  ].map((item, index) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setDuesDrill(item.key)}
                      className={`min-w-0 px-2 py-3 text-center transition hover:bg-yellow-100 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-red-500 ${index > 0 ? "border-l border-yellow-300" : ""}`}
                    >
                      <span className="block text-xs font-bold text-red-700 sm:text-sm">
                        {item.title}
                      </span>
                      <span className="mt-2 block break-words text-base font-extrabold text-slate-900 sm:text-lg">
                        {"\u20B9"}{money(item.amount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {!canView ? (
            <div className="rounded-xl border border-red-100 bg-white p-6 text-red-700">
              Aapke account ko Sales Summary dekhne ki permission nahi hai.
            </div>
          ) : dataLoading ? (
            <div className="rounded-xl bg-white p-6 text-slate-500 shadow-sm">
              Loading sales data...
            </div>
          ) : errorMessage ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">
              {errorMessage}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              {summaryCards.map((card, index) => (
                <button
                  key={card.title}
                  onClick={card.click}
                  className="grid min-h-[190px] grid-cols-[0.9fr_1.1fr] overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
                >
                  <div className={`flex flex-col items-center justify-center px-3 text-center text-white ${
                    index === 0
                      ? "bg-red-700"
                      : index === 1
                        ? "bg-slate-700"
                        : "bg-rose-800"
                  }`}>
                    <span className="text-lg font-extrabold">
                      {card.title}
                    </span>
                    <span className="mt-3 text-xl font-extrabold">
                      {"\u20B9"}{money(card.total)}
                    </span>
                    <span className="mt-4 text-xs text-white/80">
                      View Details {"\u2192"}
                    </span>
                  </div>

                  <div className="flex flex-col justify-center p-3">
                    {DASHBOARD_MODES.map((mode) => (
                      <div
                        key={mode.key}
                        className="flex items-center justify-between border-b border-slate-100 py-1.5 text-xs last:border-0"
                      >
                        <span className="font-semibold text-slate-600">
                          {mode.label}
                        </span>
                        <span className="font-bold text-slate-800">
                          {"\u20B9"}{money(getModeTotal(card.from, card.to, mode.key))}
                        </span>
                      </div>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mb-5">
          <h2 className="text-xl font-bold text-slate-800">
            Management Modules
          </h2>
          <div className="mt-2 h-1 w-16 rounded bg-red-600" />
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((item) => (
            <button
              key={item.name}
              type="button"
              disabled={!item.active}
              onClick={() => item.active && router.push(item.path)}
              className={`rounded-xl border bg-white p-7 text-left shadow-sm transition ${
                item.active
                  ? "cursor-pointer border-red-200 hover:-translate-y-1 hover:border-red-500 hover:shadow-lg"
                  : "cursor-not-allowed border-slate-200 opacity-75"
              }`}
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-2xl">
                {item.icon}
              </div>

              <h3 className="text-lg font-bold text-red-800">
                {item.name}
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                {item.description}
              </p>

              <p className="mt-5 text-xs font-semibold text-red-600">
                {item.active ? "Open Module \u2192" : "Coming Soon"}
              </p>
            </button>
          ))}

          {canCreateUser && (
            <button
              onClick={() => router.push("/user-management")}
              className="rounded-xl border border-red-200 bg-white p-7 text-left shadow-sm transition hover:-translate-y-1 hover:border-red-500 hover:shadow-lg"
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-2xl">
                {String.fromCodePoint(0x1F465)}
              </div>

              <h3 className="text-lg font-bold text-red-800">
                User Management
              </h3>

              <p className="mt-2 text-sm text-slate-500">
                Create users and manage permissions
              </p>

              <p className="mt-5 text-sm font-bold text-red-600">
                Open User Management {"\u2192"}
              </p>
            </button>
          )}
        </div>

        <footer className="mt-12 border-t border-slate-200 pt-5 text-center text-xs text-slate-400">
          HOTEL VAIBHAV {"\u00A9"} 2026 | Hotel Management System
        </footer>
      </section>

      {drill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
          <div className="max-h-[90vh] w-full max-w-6xl overflow-hidden rounded-xl bg-white shadow-2xl">

            <div className="flex items-center justify-between bg-red-700 px-5 py-4 text-white">
              <div>
                <h3 className="font-bold">{drill.title}</h3>
                <p className="mt-1 text-xs text-red-100">
                  {displayDate(drill.from)} to {displayDate(drill.to)}
                </p>
              </div>

              <button
                onClick={() => setDrill(null)}
                className="rounded bg-white/20 px-3 py-1 font-bold hover:bg-white/30"
              >
                âœ•
              </button>
            </div>

            <div className="max-h-[75vh] overflow-auto p-4">

              {drill.level === "months" && (
                <div>
                  <h4 className="mb-3 font-bold text-slate-700">
                    Month Wise Sale
                  </h4>

                  {getMonthRows(drill.from, drill.to).length === 0 ? (
                    <p className="py-8 text-center text-slate-500">
                      Is financial year mein abhi koi sale nahi hai.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[450px] text-sm">
                        <thead className="bg-red-50 text-red-800">
                          <tr>
                            <th className="border p-3 text-left">Month</th>
                            <th className="border p-3 text-right">Total Sale</th>
                            <th className="border p-3 text-center">Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getMonthRows(drill.from, drill.to).map((item) => (
                            <tr key={item.month} className="hover:bg-red-50">
                              <td className="border p-3 font-semibold">
                                {getMonthName(item.month)}
                              </td>
                              <td className="border p-3 text-right font-bold">
                                {"\u20B9"}{money(item.total)}
                              </td>
                              <td className="border p-3 text-center">
                                <button
                                  onClick={() =>
                                    setDrill({
                                      level: "dates",
                                      title: `${getMonthName(item.month)} - Date Wise`,
                                      from: item.from,
                                      to: item.to,
                                    })
                                  }
                                  className="font-bold text-red-700 underline"
                                >
                                  View {"\u2192"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {drill.level === "dates" && (
                <div>
                  <h4 className="mb-3 font-bold text-slate-700">
                    Date Wise Sale
                  </h4>

                  {getDateRows(drill.from, drill.to).length === 0 ? (
                    <p className="py-8 text-center text-slate-500">
                      Is period mein abhi koi sale nahi hai.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[450px] text-sm">
                        <thead className="bg-red-50 text-red-800">
                          <tr>
                            <th className="border p-3 text-left">Date</th>
                            <th className="border p-3 text-right">Total Sale</th>
                            <th className="border p-3 text-center">Details</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getDateRows(drill.from, drill.to).map((item) => (
                            <tr key={item.date} className="hover:bg-red-50">
                              <td className="border p-3 font-semibold">
                                {displayDate(item.date)}
                              </td>
                              <td className="border p-3 text-right font-bold">
                                {"\u20B9"}{money(item.total)}
                              </td>
                              <td className="border p-3 text-center">
                                <button
                                  onClick={() =>
                                    openDepartments(
                                      item.date,
                                      item.date,
                                      displayDate(item.date)
                                    )
                                  }
                                  className="font-bold text-red-700 underline"
                                >
                                  View {"\u2192"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {drill.level === "departments" && (
                <div>
                  <h4 className="mb-3 font-bold text-slate-700">
                    Department Wise Payment Details
                  </h4>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-sm">
                      <thead className="bg-red-50 text-red-800">
                        <tr>
                          <th className="border p-3 text-left">
                            Department
                          </th>
                          {DEPARTMENT_MODES.map((mode) => (
                            <th
                              key={mode.key}
                              className="border p-3 text-right"
                            >
                              {mode.label}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {getDepartmentRows(drill.from, drill.to).map(
                          (row) => (
                            <tr
                              key={row.department.category}
                              className="hover:bg-red-50/50"
                            >
                              <td className="border p-3 font-semibold">
                                {row.department.label}
                              </td>

                              {row.values.map((item) => (
                                <td
                                  key={item.key}
                                  className="border p-3 text-right"
                                >
                                  {item.amount > 0 ? (
                                    <button
                                      onClick={() =>
                                        openBills(
                                          row.department,
                                          item.key,
                                          drill.from,
                                          drill.to
                                        )
                                      }
                                      className="font-bold text-red-700 underline decoration-dotted underline-offset-4"
                                    >
                                      {"\u20B9"}{money(item.amount)}
                                    </button>
                                  ) : (
                                    <span className="text-slate-300">{"\u2014"}</span>
                                  )}
                                </td>
                              ))}
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {drill.level === "bills" && (
                <div>
                  <h4 className="mb-3 font-bold text-slate-700">
                    Bill Wise Details
                  </h4>

                  {getBillRows().length === 0 ? (
                    <p className="py-8 text-center text-slate-500">
                      Koi bill detail nahi mili.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[750px] text-sm">
                        <thead className="bg-red-50 text-red-800">
                          <tr>
                            <th className="border p-3 text-left">Date</th>
                            <th className="border p-3 text-left">Bill No</th>
                            <th className="border p-3 text-left">Guest / Company</th>
                            <th className="border p-3 text-right">GST</th>
                            <th className="border p-3 text-right">Total Bill</th>
                            <th className="border p-3 text-right">Payment</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getBillRows().map((item) => (
                            <tr key={item.sale.id}>
                              <td className="border p-3">
                                {displayDate(item.sale.sale_date)}
                              </td>
                              <td className="border p-3">
                                {item.sale.bill_no || "\u2014"}
                              </td>
                              <td className="border p-3">
                                {item.sale.guest || item.sale.company || "\u2014"}
                              </td>
                              <td className="border p-3 text-right">
                                {"\u20B9"}{money(item.sale.gst)}
                              </td>
                              <td className="border p-3 text-right">
                                {"\u20B9"}{money(item.sale.total)}
                              </td>
                              <td className="border p-3 text-right font-bold">
                                {"\u20B9"}{money(item.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {drill.level === "room_posts" && (
                <div>
                  <h4 className="mb-3 font-bold text-slate-700">
                    Room Post Details
                  </h4>

                  {getRoomPostRows().length === 0 ? (
                    <p className="py-8 text-center text-slate-500">
                      Is department mein Room Post details nahi mili.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[650px] text-sm">
                        <thead className="bg-red-50 text-red-800">
                          <tr>
                            <th className="border p-3 text-left">Date</th>
                            <th className="border p-3 text-left">Outlet Bill No</th>
                            <th className="border p-3 text-left">Room Bill No</th>
                            <th className="border p-3 text-left">Room No</th>
                            <th className="border p-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getRoomPostRows().map((item, index) => (
                            <tr key={`${item.detail.restaurant_sale_id}-${index}`}>
                              <td className="border p-3">
                                {item.sale?.sale_date
                                  ? displayDate(item.sale.sale_date)
                                  : "\u2014"}
                              </td>
                              <td className="border p-3">
                                {item.sale?.bill_no || "\u2014"}
                              </td>
                              <td className="border p-3">
                                {item.detail.room_bill_no}
                              </td>
                              <td className="border p-3">
                                {item.detail.room_no}
                              </td>
                              <td className="border p-3 text-right font-bold">
                                {"\u20B9"}{money(Number(item.detail.amount || 0))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="border-t bg-slate-50 px-5 py-3 text-right">
              <button
                onClick={() => setDrill(null)}
                className="rounded-lg bg-red-700 px-5 py-2 text-sm font-bold text-white hover:bg-red-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {duesDrill && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3">
          <div className="max-h-[90vh] w-full max-w-6xl overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-red-700 px-5 py-4 text-white">
              <h3 className="text-lg font-bold">
                {duesDrill === "total"
                  ? "Total Dues - Bill Wise Details"
                  : duesDrill === "today"
                    ? "Today Received - Details"
                    : "Outstanding Balance - Bill Wise Details"}
              </h3>
              <button
                onClick={() => setDuesDrill(null)}
                className="rounded bg-white/20 px-3 py-1 font-bold"
              >
                âœ•
              </button>
            </div>

            <div className="max-h-[70vh] overflow-auto p-4">
              <table className="w-full border-collapse text-sm">
                <thead className="sticky top-0 bg-slate-100">
                  <tr>
                    {(duesDrill === "today"
                      ? ["Received Date", "Bill No", "Company / Guest", "Outlet", "Amount", "Mode"]
                      : ["Date", "Bill No", "Company / Guest", "Outlet", "Original Dues", "Received", "Pending Balance"]
                    ).map((heading) => (
                      <th key={heading} className="border p-3 text-left font-bold">
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {duesDrill === "today" ? (
                    todayReceiptRows.map((receipt: any, index: number) => {
                      const bill = duesBills.find(
                        (b) => b.category === receipt.sale_category && b.id === receipt.sale_id
                      );

                      return (
                        <tr key={index} className="hover:bg-slate-50">
                          <td className="border p-3">{displayDate(receipt.received_date)}</td>
                          <td className="border p-3">{bill?.bill_no || "-"}</td>
                          <td className="border p-3">{bill?.company || bill?.guest || receipt.guest_name || "-"}</td>
                          <td className="border p-3">{bill?.outlet || "-"}</td>
                          <td className="border p-3 text-right font-bold">{"\u20B9"}{money(Number(receipt.amount || 0))}</td>
                          <td className="border p-3">{String(receipt.payment_mode || "").toUpperCase()}</td>
                        </tr>
                      );
                    })
                  ) : (
                    duesBillRows
                      .filter((bill) => duesDrill === "total" || bill.pending > 0)
                      .map((bill) => (
                        <tr key={bill.category + bill.id} className="hover:bg-slate-50">
                          <td className="border p-3">{displayDate(bill.sale_date)}</td>
                          <td className="border p-3">{bill.bill_no || "-"}</td>
                          <td className="border p-3">{bill.company || bill.guest || "-"}</td>
                          <td className="border p-3">{bill.outlet}</td>
                          <td className="border p-3 text-right">{"\u20B9"}{money(bill.originalDues)}</td>
                          <td className="border p-3 text-right">{"\u20B9"}{money(bill.received)}</td>
                          <td className="border p-3 text-right font-bold text-red-700">{"\u20B9"}{money(bill.pending)}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>

              {(duesDrill === "today" ? todayReceiptRows.length : duesBillRows.filter((bill) => duesDrill === "total" || bill.pending > 0).length) === 0 && (
                <p className="p-8 text-center text-slate-500">
                  No records found.
                </p>
              )}
            </div>

            <div className="border-t bg-slate-50 px-5 py-3 text-right">
              <button
                onClick={() => setDuesDrill(null)}
                className="rounded-lg bg-red-700 px-5 py-2 text-sm font-bold text-white hover:bg-red-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}
































