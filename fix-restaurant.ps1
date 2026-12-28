$ErrorActionPreference = "Stop"

$path = ".\src\app\restaurant-sale\page.tsx"

$content = Get-Content $path -Raw

$replacement = @'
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

      if (roomPosts.length > 0) {
        const roomPostRows = roomPosts.map((item) => ({
          restaurant_sale_id: sale.id,
          room_bill_no: item.room_bill_no,
          room_no: item.room_no,
          amount: number(item.amount),
        }));

        const { error } = await supabase
          .from("restaurant_room_posts")
          .insert(roomPostRows);

        if (error) {
          throw new Error(
            "Sale save ho gayi, lekin Room Post details save nahi hui: " +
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
        { payment_mode: "nc", amount: number(nc) },
      ]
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

'@

$pattern = '(?s)  function addRoomPost\(\).*?(?=  const inputClass =)'

if ($content -notmatch $pattern) {
    throw "Target code nahi mila. Original file change nahi hui."
}

$content = [regex]::Replace($content, $pattern, $replacement)

Set-Content -Path $path -Value $content -Encoding utf8

Write-Host "Restaurant Sale code successfully corrected." -ForegroundColor Green
