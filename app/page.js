"use client";
import React, { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

// Bhargavi Chicken & Mutton Center - Manikchand Rd, Greenhills Colony, Mallapur 500076
const SHOP_LAT = 17.4426;
const SHOP_LNG = 78.5675;
const SHOP_PHONE = "919542781927";
const SHOP_UPI_ID = "9542781927@ybl"; // Update to your exact PhonePe Business UPI ID anytime

function calcDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25).toFixed(2));
}

export default function BhargaviStore() {
  const [tab, setTab] = useState("shop"); // shop | orders | admin
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [selectedCuts, setSelectedCuts] = useState({});
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [address, setAddress] = useState("");
  const [deliveryType, setDeliveryType] = useState("delivery");
  const [distanceKm, setDistanceKm] = useState(null);
  const [paymentMode, setPaymentMode] = useState("phonepe_qr");
  const [utrNumber, setUtrNumber] = useState("");
  const [referralCodeInput, setReferralCodeInput] = useState("");
  const [referralOrdersLeft, setReferralOrdersLeft] = useState(0);
  const [myReferralCode, setMyReferralCode] = useState("");
  const [orders, setOrders] = useState([]);
  const [staffPin, setStaffPin] = useState("");
  const [staffRole, setStaffRole] = useState(null); // proprietor | counter | delivery
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetchProducts();
    const savedPhone = localStorage.getItem("bhargavi_phone");
    if (savedPhone) {
      setCustomerPhone(savedPhone);
      loadCustomerWallet(savedPhone);
      fetchCustomerOrders(savedPhone);
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("ref")) setReferralCodeInput(params.get("ref").toUpperCase());
  }, []);

  async function fetchProducts() {
    setLoading(true);
    const { data } = await supabase.from("products").select("*").order("sort_order");
    if (data) setProducts(data);
    setLoading(false);
  }

  async function loadCustomerWallet(phone) {
    if (!phone || phone.length < 10) return;
    localStorage.setItem("bhargavi_phone", phone);
    const code = "BHARGAVI-" + phone.slice(-4);
    setMyReferralCode(code);
    // Track local wallet credits synced with orders
    const savedCredits = Number(localStorage.getItem(`ref_credits_${phone}`) || 0);
    setReferralOrdersLeft(savedCredits);
  }

  async function fetchCustomerOrders(phone) {
    const { data } = await supabase
      .from("orders")
      .select("*")
      .eq("customer_phone", phone)
      .order("created_at", { ascending: false });
    if (data) setOrders(data);
  }

  async function fetchAllOrdersForStaff() {
    const { data } = await supabase
      .from("orders")
      .select("*")
      .order("created_at", { ascending: false });
    if (data) setOrders(data);
  }

  function checkGpsDistance() {
    if (!navigator.geolocation) {
      setMsg("GPS not supported on this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const km = calcDistanceKm(SHOP_LAT, SHOP_LNG, pos.coords.latitude, pos.coords.longitude);
        setDistanceKm(km);
        if (km > 3) {
          setDeliveryType("pickup");
          setMsg(`You are ${km} km away (Delivery limit is 3 km). Switched to Self-Pickup!`);
        } else {
          setDeliveryType("delivery");
          setMsg(`Great! You are ${km} km away — Eligible for 30-min Home Delivery.`);
        }
      },
      () => setMsg("Please allow location permission to check 3 km delivery radius.")
    );
  }

  function addToCart(product, qtyMultiplier = 1) {
    const cut =
      product.cut_options?.length > 0
        ? selectedCuts[product.id] || product.cut_options[0]
        : "Standard";
    const key = `${product.id}-${cut}-${qtyMultiplier}`;
    const unitLabel =
      product.unit === "per kg"
        ? qtyMultiplier === 0.5
          ? "500g"
          : "1 kg"
        : product.unit;
    const itemPrice = Math.round(product.price * qtyMultiplier);

    setCart((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, count: i.count + 1 } : i));
      }
      return [
        ...prev,
        {
          key,
          id: product.id,
          name: product.name,
          cut,
          unitLabel,
          price: itemPrice,
          count: 1
        }
      ];
    });
  }

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.count, 0);
  const hasDiscount = referralOrdersLeft > 0 || referralCodeInput.startsWith("BHARGAVI-");
  const referralDiscount = hasDiscount ? Math.min(Math.round(subtotal * 0.1), 100) : 0;
  const totalAmount = Math.max(subtotal - referralDiscount, 0);

  async function placeOrder() {
    if (!customerName || customerPhone.length < 10) {
      setMsg("Please enter your Name and 10-digit Mobile Number.");
      return;
    }
    if (deliveryType === "delivery" && !address) {
      setMsg("Please enter your Mallapur delivery address.");
      return;
    }
    if (paymentMode === "phonepe_qr" && utrNumber.length < 6) {
      setMsg("Please pay via PhonePe QR/UPI and enter the last 6+ digits of UTR/Ref ID.");
      return;
    }

    const orderNumber = "BCM-" + Math.floor(100000 + Math.random() * 900000);
    const { error } = await supabase.from("orders").insert({
      order_number: orderNumber,
      customer_name: customerName,
      customer_phone: customerPhone,
      delivery_type: deliveryType,
      delivery_address: deliveryType === "delivery" ? address : "Shop Self-Pickup",
      distance_km: distanceKm,
      items: cart,
      subtotal,
      referral_discount: referralDiscount,
      total_amount: totalAmount,
      payment_mode: paymentMode,
      utr_number: paymentMode === "phonepe_qr" ? utrNumber : null,
      payment_verified: false,
      status: "pending"
    });

    if (error) {
      setMsg("Order error: " + error.message);
      return;
    }

    if (referralOrdersLeft > 0) {
      const nextLeft = referralOrdersLeft - 1;
      setReferralOrdersLeft(nextLeft);
      localStorage.setItem(`ref_credits_${customerPhone}`, String(nextLeft));
    }

    const summaryText = cart
      .map((i) => `${i.name} (${i.cut} - ${i.unitLabel}) x${i.count}`)
      .join(", ");
    const waText = encodeURIComponent(
      `New Order *${orderNumber}* - Bhargavi Chicken & Mutton Center\nName: ${customerName} (${customerPhone})\nItems: ${summaryText}\nTotal: ₹${totalAmount} (${paymentMode === "phonepe_qr" ? "Paid UPI UTR: " + utrNumber : "Cash on Delivery"})\nMode: ${deliveryType.toUpperCase()} - ${address || "Pickup"}`
    );

    setCart([]);
    setUtrNumber("");
    setMsg(`Order ${orderNumber} placed! Opening WhatsApp confirmation...`);
    fetchCustomerOrders(customerPhone);
    setTab("orders");
    window.open(`https://wa.me/${SHOP_PHONE}?text=${waText}`, "_blank");
  }

  function unlockStaff() {
    // Proprietor PIN: 9542 | Counter Butcher PIN: 1122 | Delivery Boy PIN: 3344
    if (staffPin === "9542") setStaffRole("proprietor");
    else if (staffPin === "1122") setStaffRole("counter");
    else if (staffPin === "3344") setStaffRole("delivery");
    else {
      setMsg("Invalid Staff PIN");
      return;
    }
    fetchAllOrdersForStaff();
  }

  async function updateProductRate(id, newPrice, inStock, comingSoon) {
    await supabase
      .from("products")
      .update({ price: Number(newPrice), in_stock: inStock, coming_soon: comingSoon, updated_at: new Date() })
      .eq("id", id);
    fetchProducts();
    setMsg("Live rate updated!");
  }

  async function updateOrderStatus(order, newStatus, verifyPay = order.payment_verified) {
    await supabase
      .from("orders")
      .update({ status: newStatus, payment_verified: verifyPay })
      .eq("id", order.id);
    fetchAllOrdersForStaff();
    const waUpdate = encodeURIComponent(
      `Bhargavi Chicken & Mutton Center: Your order *${order.order_number}* is now *${newStatus.toUpperCase()}*. Thank you!`
    );
    window.open(`https://wa.me/91${order.customer_phone}?text=${waUpdate}`, "_blank");
  }

  function exportSalesCsv() {
    const headers = ["OrderNo,Date,Customer,Phone,Type,Subtotal,Discount,Total,PaymentMode,UTR,Status"];
    const rows = orders.map(
      (o) =>
        `${o.order_number},${new Date(o.created_at).toLocaleDateString()},"${o.customer_name}",${o.customer_phone},${o.delivery_type},${o.subtotal},${o.referral_discount},${o.total_amount},${o.payment_mode},${o.utr_number || ""},${o.status}`
    );
    const blob = new Blob([headers.concat(rows).join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Bhargavi_Sales_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  const upiLink = `upi://pay?pa=${SHOP_UPI_ID}&pn=Bhargavi%20Chicken%20Center&am=${totalAmount}&cu=INR`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiLink)}`;

  return (
    <div className="max-w-lg mx-auto min-h-screen pb-24 bg-white shadow-sm">
      {/* Header */}
      <header className="bg-red-700 text-white p-4 sticky top-0 z-20 shadow">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="font-bold text-lg leading-tight">BHARGAVI CHICKEN & MUTTON</h1>
            <p className="text-xs text-red-100">Manikchand Rd, Mallapur • Delivery within 3 km</p>
          </div>
          <a
            href={`https://wa.me/${SHOP_PHONE}?text=Hi%20Bhargavi%20Chicken%20Center,%20I%20need%20help%20with%20an%20order`}
            target="_blank"
            className="bg-green-500 text-white text-xs font-semibold px-3 py-1.5 rounded-full"
          >
            WhatsApp Support
          </a>
        </div>
        <div className="flex gap-2 mt-3 text-xs font-semibold">
          <button onClick={() => setTab("shop")} className={`flex-1 py-1.5 rounded ${tab === "shop" ? "bg-white text-red-700" : "bg-red-800"}`}>
            Fresh Menu
          </button>
          <button onClick={() => setTab("orders")} className={`flex-1 py-1.5 rounded ${tab === "orders" ? "bg-white text-red-700" : "bg-red-800"}`}>
            My Orders & Wallet
          </button>
          <button onClick={() => setTab("admin")} className={`flex-1 py-1.5 rounded ${tab === "admin" ? "bg-white text-red-700" : "bg-red-800"}`}>
            Shop Staff
          </button>
        </div>
      </header>

      {msg && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-xs p-2.5 flex justify-between">
          <span>{msg}</span>
          <button onClick={() => setMsg("")} className="font-bold ml-2">✕</button>
        </div>
      )}

      {/* SHOP TAB */}
      {tab === "shop" && (
        <main className="p-4 space-y-4">
          <div className="bg-red-50 border border-red-100 rounded-xl p-3 flex justify-between items-center">
            <div>
              <p className="text-xs font-bold text-red-800">Refer & Earn 10% OFF (3 Orders!)</p>
              <p className="text-[11px] text-stone-600">Share your shop link; when a friend orders, unlock 10% off your next 3 orders.</p>
            </div>
            <button
              onClick={() => {
                const shareUrl = `${window.location.origin}/?ref=${myReferralCode || "BHARGAVI-NEW"}`;
                navigator.clipboard.writeText(shareUrl);
                setMsg("Referral link copied! Share on WhatsApp.");
              }}
              className="bg-red-700 text-white text-xs px-3 py-1.5 rounded-lg font-semibold shrink-0"
            >
              Share Link
            </button>
          </div>

          {loading ? (
            <p className="text-center text-sm text-stone-500 py-8">Loading today's fresh rates...</p>
          ) : (
            products.map((p) => (
              <div key={p.id} className="border rounded-xl p-3.5 shadow-sm bg-white">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] uppercase tracking-wider font-bold text-red-600">{p.category}</span>
                    <h2 className="font-bold text-base">{p.name}</h2>
                    {p.coming_soon ? (
                      <span className="inline-block mt-1 bg-amber-100 text-amber-800 text-xs font-bold px-2.5 py-0.5 rounded-full">
                        Coming Soon
                      </span>
                    ) : (
                      <p className="text-sm font-bold text-stone-800 mt-0.5">
                        ₹{p.price} <span className="text-xs font-normal text-stone-500">/ {p.unit}</span>
                      </p>
                    )}
                  </div>
                  {!p.coming_soon && !p.in_stock && (
                    <span className="bg-stone-200 text-stone-600 text-xs px-2 py-1 rounded font-semibold">Sold Out</span>
                  )}
                </div>

                {!p.coming_soon && p.in_stock && (
                  <div className="mt-3 pt-2.5 border-t flex flex-wrap gap-2 items-center justify-between">
                    {p.cut_options?.length > 0 ? (
                      <select
                        value={selectedCuts[p.id] || p.cut_options[0]}
                        onChange={(e) => setSelectedCuts({ ...selectedCuts, [p.id]: e.target.value })}
                        className="text-xs border rounded-lg px-2 py-1.5 bg-stone-50 font-medium"
                      >
                        {p.cut_options.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-stone-400">Fresh Daily Stock</span>
                    )}

                    <div className="flex gap-1.5">
                      {p.unit === "per kg" && (
                        <button
                          onClick={() => addToCart(p, 0.5)}
                          className="border border-red-700 text-red-700 text-xs font-bold px-2.5 py-1.5 rounded-lg"
                        >
                          + 500g (₹{Math.round(p.price * 0.5)})
                        </button>
                      )}
                      <button
                        onClick={() => addToCart(p, 1)}
                        className="bg-red-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                      >
                        + Add {p.unit === "per kg" ? "1 kg" : p.unit}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}

          {/* Checkout Box */}
          {cart.length > 0 && (
            <div className="border-2 border-red-700 rounded-xl p-4 bg-red-50/30 space-y-3">
              <h3 className="font-bold text-base">Your Basket ({cart.reduce((s, i) => s + i.count, 0)} items)</h3>
              {cart.map((item) => (
                <div key={item.key} className="flex justify-between items-center text-xs bg-white p-2 rounded border">
                  <div>
                    <p className="font-bold">{item.name}</p>
                    <p className="text-stone-500">{item.cut} • {item.unitLabel} × {item.count}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">₹{item.price * item.count}</span>
                    <button
                      onClick={() => setCart(cart.filter((c) => c.key !== item.key))}
                      className="text-red-600 font-bold px-1"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}

              <div className="text-xs space-y-1 pt-2 border-t">
                <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal}</span></div>
                {referralDiscount > 0 && (
                  <div className="flex justify-between text-green-700 font-bold">
                    <span>Referral 10% Off</span><span>- ₹{referralDiscount}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-bold pt-1">
                  <span>Total Payable</span><span>₹{totalAmount}</span>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <input
                  placeholder="Your Full Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full border rounded-lg p-2 text-xs"
                />
                <input
                  placeholder="10-digit Mobile Number"
                  value={customerPhone}
                  onChange={(e) => {
                    setCustomerPhone(e.target.value);
                    loadCustomerWallet(e.target.value);
                  }}
                  className="w-full border rounded-lg p-2 text-xs"
                />
                <input
                  placeholder="Referral Code (Optional, e.g. BHARGAVI-1927)"
                  value={referralCodeInput}
                  onChange={(e) => setReferralCodeInput(e.target.value.toUpperCase())}
                  className="w-full border rounded-lg p-2 text-xs"
                />

                <div className="flex gap-2">
                  <button
                    onClick={() => setDeliveryType("delivery")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border ${deliveryType === "delivery" ? "bg-red-700 text-white" : "bg-white"}`}
                  >
                    Home Delivery (≤3 km)
                  </button>
                  <button
                    onClick={() => setDeliveryType("pickup")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border ${deliveryType === "pickup" ? "bg-red-700 text-white" : "bg-white"}`}
                  >
                    Shop Self-Pickup
                  </button>
                </div>

                {deliveryType === "delivery" && (
                  <div className="space-y-1.5">
                    <button
                      onClick={checkGpsDistance}
                      className="w-full bg-stone-800 text-white text-xs py-2 rounded-lg font-semibold"
                    >
                      Verify My Location (3 km Check)
                    </button>
                    <input
                      placeholder="House No, Street, Colony, Mallapur"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full border rounded-lg p-2 text-xs"
                    />
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => setPaymentMode("phonepe_qr")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border ${paymentMode === "phonepe_qr" ? "bg-purple-700 text-white" : "bg-white"}`}
                  >
                    PhonePe QR / RuPay CC / UPI
                  </button>
                  <button
                    onClick={() => setPaymentMode("cod")}
                    className={`flex-1 py-2 text-xs font-bold rounded-lg border ${paymentMode === "cod" ? "bg-stone-800 text-white" : "bg-white"}`}
                  >
                    Pay on Delivery
                  </button>
                </div>

                {paymentMode === "phonepe_qr" && (
                  <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-center space-y-2">
                    <p className="text-xs font-bold text-purple-900">Scan or Tap to Pay ₹{totalAmount} via PhonePe / UPI / RuPay Credit Card</p>
                    <img src={qrImageUrl} alt="PhonePe Payment QR" className="mx-auto rounded-lg border bg-white p-1" />
                    <a href={upiLink} className="inline-block bg-purple-700 text-white text-xs font-bold px-4 py-2 rounded-lg">
                      Open PhonePe / GPay App
                    </a>
                    <input
                      placeholder="Enter UPI / PhonePe UTR Ref Number"
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      className="w-full border rounded-lg p-2 text-xs bg-white"
                    />
                  </div>
                )}

                <button
                  onClick={placeOrder}
                  className="w-full bg-green-600 text-white font-bold py-3 rounded-xl text-sm shadow"
                >
                  Confirm Order • ₹{totalAmount}
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* MY ORDERS & WALLET TAB */}
      {tab === "orders" && (
        <main className="p-4 space-y-4">
          <div className="bg-stone-900 text-white rounded-xl p-4">
            <p className="text-xs text-stone-400">Your Referral Code</p>
            <p className="text-lg font-bold tracking-wider">{myReferralCode || "Enter mobile on Menu tab"}</p>
            <p className="text-xs text-amber-400 mt-1">
              10% Discount Orders Remaining: <strong>{referralOrdersLeft}</strong>
            </p>
          </div>
          <h3 className="font-bold text-sm">Recent Orders</h3>
          {orders.length === 0 ? (
            <p className="text-xs text-stone-500">No orders found for this number yet.</p>
          ) : (
            orders.map((o) => (
              <div key={o.id} className="border rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between font-bold">
                  <span>{o.order_number}</span>
                  <span className="uppercase text-red-700">{o.status}</span>
                </div>
                <p className="text-stone-600">{o.items.map((i) => `${i.name} (${i.cut}) x${i.count}`).join(", ")}</p>
                <p className="font-bold">Total: ₹{o.total_amount} • {o.payment_mode.toUpperCase()}</p>
              </div>
            ))
          )}
        </main>
      )}

      {/* STAFF / PROPRIETOR ADMIN TAB */}
      {tab === "admin" && (
        <main className="p-4 space-y-4">
          {!staffRole ? (
            <div className="border rounded-xl p-4 space-y-3">
              <h3 className="font-bold text-sm">Staff & Proprietor Login</h3>
              <p className="text-xs text-stone-500">Enter your assigned PIN (Proprietor / Counter / Delivery)</p>
              <input
                type="password"
                placeholder="Enter 4-digit Staff PIN"
                value={staffPin}
                onChange={(e) => setStaffPin(e.target.value)}
                className="w-full border rounded-lg p-2.5 text-sm"
              />
              <button onClick={unlockStaff} className="w-full bg-red-700 text-white font-bold py-2.5 rounded-lg text-xs">
                Unlock Dashboard
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex justify-between items-center bg-stone-100 p-3 rounded-xl">
                <span className="text-xs font-bold uppercase">Role: {staffRole}</span>
                {staffRole === "proprietor" && (
                  <button onClick={exportSalesCsv} className="bg-green-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg">
                    Download Excel / CSV
                  </button>
                )}
              </div>

              {/* Live Morning Rate Updater (Proprietor & Counter) */}
              {(staffRole === "proprietor" || staffRole === "counter") && (
                <div className="space-y-2">
                  <h3 className="font-bold text-sm">Daily Rate & Stock Control</h3>
                  {products.map((p) => (
                    <div key={p.id} className="border rounded-lg p-2.5 text-xs flex flex-wrap gap-2 items-center justify-between">
                      <span className="font-bold w-40">{p.name}</span>
                      <input
                        type="number"
                        defaultValue={p.price}
                        onBlur={(e) => updateProductRate(p.id, e.target.value, p.in_stock, p.coming_soon)}
                        className="w-20 border rounded p-1 font-bold"
                      />
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={p.in_stock}
                          onChange={(e) => updateProductRate(p.id, p.price, e.target.checked, p.coming_soon)}
                        />
                        In Stock
                      </label>
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={p.coming_soon}
                          onChange={(e) => updateProductRate(p.id, p.price, p.in_stock, e.target.checked)}
                        />
                        Coming Soon
                      </label>
                    </div>
                  ))}
                </div>
              )}

              {/* Live Orders Queue */}
              <div className="space-y-2">
                <h3 className="font-bold text-sm">Live Customer Orders ({orders.length})</h3>
                {orders.map((o) => (
                  <div key={o.id} className="border rounded-xl p-3 text-xs space-y-2 bg-stone-50">
                    <div className="flex justify-between font-bold">
                      <span>{o.order_number} • {o.customer_name} ({o.customer_phone})</span>
                      <span>₹{o.total_amount}</span>
                    </div>
                    <p>{o.items.map((i) => `${i.name} [${i.cut} - ${i.unitLabel}] x${i.count}`).join(" | ")}</p>
                    <p className="text-stone-600">{o.delivery_address} • {o.payment_mode} {o.utr_number ? `(UTR: ${o.utr_number})` : ""}</p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button onClick={() => updateOrderStatus(o, "cutting", true)} className="bg-amber-600 text-white px-2.5 py-1 rounded font-semibold">
                        Verify & Cut
                      </button>
                      <button onClick={() => updateOrderStatus(o, "out_for_delivery", true)} className="bg-blue-600 text-white px-2.5 py-1 rounded font-semibold">
                        Out for Delivery
                      </button>
                      <button onClick={() => updateOrderStatus(o, "delivered", true)} className="bg-green-700 text-white px-2.5 py-1 rounded font-semibold">
                        Delivered
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
