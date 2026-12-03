"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { SiteNav } from "@/components/layout/site-nav"
import { useCart } from "@/lib/cart/cart-context"
import { formatPrice } from "@/lib/format"
import {
  initializeCheckout,
  CheckoutApiError,
  type CheckoutUnavailableItem,
  type ShippingAddress,
} from "@/lib/api/checkout"

function buildWhatsAppUrl(phone: string, message?: string) {
  let digits = phone.replace(/\D/g, "")

  if (digits.startsWith("0")) {
    digits = `234${digits.slice(1)}`
  }

  const query = message ? `?text=${encodeURIComponent(message)}` : ""
  return `https://wa.me/${digits}${query}`
}

/**
 * Paystack's published NGN local-fee schedule:
 * 1.5%, plus ₦100 from ₦2,500 upward, capped at ₦2,000.
 * The gross-up accounts for Paystack charging its percentage on the
 * additional fee amount as well. Values are calculated in kobo.
 */
function estimatePaystackLocalFeeKobo(productSubtotalKobo: number) {
  if (!Number.isFinite(productSubtotalKobo) || productSubtotalKobo <= 0) return 0

  const percentageRate = 0.015
  const flatFeeKobo = productSubtotalKobo >= 250_000 ? 10_000 : 0
  const feeCapKobo = 200_000
  const feeBeforeGrossUp = productSubtotalKobo * percentageRate + flatFeeKobo

  if (feeBeforeGrossUp > feeCapKobo) return feeCapKobo

  const grossAmountKobo =
    Math.round((productSubtotalKobo + flatFeeKobo) / (1 - percentageRate)) + 1

  return Math.min(Math.max(grossAmountKobo - productSubtotalKobo, 0), feeCapKobo)
}

export default function CheckoutPage() {
  const { items, totalPrice, totalCount } = useCart()

  const [form, setForm] = useState<
    ShippingAddress & { email: string }
  >({
    email: "",
    firstName: "",
    lastName: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    country: "Nigeria",
  })

  const [checkoutLockLoading, setCheckoutLockLoading] = useState(true)
  const [checkoutLocked, setCheckoutLocked] = useState(false)
  const [checkoutLockMessage, setCheckoutLockMessage] = useState("")

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)

  const [unavailableItems, setUnavailableItems] = useState<
    CheckoutUnavailableItem[]
  >([])

  const [customerCareWhatsApp, setCustomerCareWhatsApp] = useState<
    string | null
  >(null)

  const isOutOfStock = errorCode === "OUT_OF_STOCK"

  function update<K extends keyof typeof form>(
    key: K,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }))
    setError(null)
  }

  function closeStockDrawer() {
    setError(null)
    setErrorCode(null)
    setUnavailableItems([])
    setCustomerCareWhatsApp(null)
  }

  useEffect(() => {
    let active = true
    fetch("/api/storefront-lock", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Checkout status unavailable")
        return response.json()
      })
      .then((payload) => {
        if (!active) return
        setCheckoutLocked(Boolean(payload?.checkoutLocked))
        setCheckoutLockMessage(typeof payload?.message === "string" ? payload.message : "")
      })
      .catch(() => {
        if (!active) return
        // Fail closed in the checkout UI if the authoritative lock status cannot be read.
        setCheckoutLocked(true)
        setCheckoutLockMessage("Checkout is temporarily unavailable. Please try again shortly.")
      })
      .finally(() => {
        if (active) setCheckoutLockLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!isOutOfStock) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeStockDrawer()
      }
    }

    window.addEventListener("keydown", handleEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", handleEscape)
    }
  }, [isOutOfStock])

  const isComplete = Boolean(
    form.email.trim() &&
      form.firstName.trim() &&
      form.lastName.trim() &&
      form.phone.trim() &&
      form.address.trim() &&
      form.city.trim() &&
      form.country.trim(),
  )

  async function handlePay() {
    if (submitting) return
    if (!isComplete) {
      setError("Please complete your email, name, WhatsApp number, city, delivery address and country before placing your order.")
      setErrorCode("VALIDATION_ERROR")
      return
    }

    setSubmitting(true)
    setError(null)
    setErrorCode(null)
    setUnavailableItems([])
    setCustomerCareWhatsApp(null)

    try {
      const { email, ...shippingAddress } = form

      const result = await initializeCheckout(
        email,
        shippingAddress,
        items,
      )

      window.location.href = result.authorizationUrl
    } catch (err) {
      if (err instanceof CheckoutApiError) {
        setError(err.message)
        setErrorCode(err.code ?? null)

        setUnavailableItems(
          err.details?.unavailableItems ?? [],
        )

        setCustomerCareWhatsApp(
          err.details?.customerCareWhatsApp ?? null,
        )
      } else {
        setError(
          "Something went wrong processing your order. Please try again.",
        )

        setErrorCode(null)
        setUnavailableItems([])
        setCustomerCareWhatsApp(null)
      }

      setSubmitting(false)
    }
  }

  const whatsappMessage = [
    "Hello Giftij! I tried to purchase the following item(s), but checkout notified me that the stock is unavailable:",
    ...unavailableItems.map((item) => `• ${item.name} — requested: ${item.requested}, currently available: ${item.available}`),
    "I'm still interested in getting them. Could you please let me know if they can be restocked or sourced for me? Thank you.",
  ].join("\n")

  const whatsappUrl = customerCareWhatsApp
    ? buildWhatsAppUrl(customerCareWhatsApp, whatsappMessage)
    : null

  return (
    <>
      <SiteNav theme="light" />

      <section className="gb-page-header">
        <span className="gb-page-eyebrow">Almost There</span>

        <span className="gb-page-title">Checkout</span>

        <span className="gb-page-sub">
          Review your order and enter your delivery details.
        </span>
      </section>

      <main className="gb-shop-main">
        {checkoutLockLoading ? (
          <div className="gb-empty-state" role="status">
            <p>Checking checkout availability...</p>
          </div>
        ) : checkoutLocked ? (
          <section className="gb-empty-state" aria-live="polite">
            <p style={{ fontFamily: "Georgia, serif", fontSize: 24, marginBottom: 12 }}>Checkout is temporarily unavailable</p>
            <p>{checkoutLockMessage || "Our store is preparing for launch. Please check back soon."}</p>
            <Link href="/shop" className="gb-btn" style={{ marginTop: 20 }}>Continue Browsing</Link>
          </section>
        ) : items.length === 0 ? (
          <div className="gb-empty-state">
            <p>Your cart is empty.</p>

            <Link
              href="/shop"
              className="gb-btn"
              style={{ marginTop: 20 }}
            >
              Continue Shopping
            </Link>
          </div>
        ) : (
          <div style={{ maxWidth: 640 }}>
            <p className="gb-pdp-section-title">
              Order Summary
            </p>

            {items.map((item) => (
              <div
                key={item.id}
                className="gb-cart-row"
              >
                <div className="gb-cart-thumb">
                  {item.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.image}
                      alt={item.name}
                    />
                  ) : null}
                </div>

                <div style={{ flex: 1 }}>
                  <p className="gb-product-name">
                    {item.name}
                  </p>

                  {(item.colour || item.size) && (
                    <p className="gb-product-colour">
                      {[item.colour, item.size]
                        .filter(Boolean)
                        .join(" · ")}
                      {" · "}Qty {item.quantity}
                    </p>
                  )}

                  {!item.colour && !item.size && (
                    <p className="gb-product-colour">
                      Qty {item.quantity}
                    </p>
                  )}
                </div>

                <p className="gb-product-price">
                  {formatPrice(
                    item.price * item.quantity,
                  )}
                </p>
              </div>
            ))}

            <div className="gb-cart-total">
              <span>
                Subtotal ({totalCount} item
                {totalCount === 1 ? "" : "s"})
              </span>

              <span>
                {formatPrice(totalPrice)}
              </span>
            </div>

            <div
              className="gb-cart-stock-message"
              style={{ marginBottom: 28 }}
            >
              <span className="gb-cart-stock-icon">
                ✓
              </span>

              <div>
                <strong>
                  Real-time stock check
                </strong>

                <p>
                  Stock availability is confirmed from the store in real time.
                </p>
              </div>
            </div>

            <p className="gb-pdp-section-title">
              Delivery Details
            </p>

            <div className="gb-form-grid">
              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-email"
                >
                  Email Address
                </label>

                <input
                  id="co-email"
                  type="email"
                  className="gb-form-input"
                  placeholder="you@email.com"
                  value={form.email}
                  onChange={(e) =>
                    update(
                      "email",
                      e.target.value,
                    )
                  }
                />
              </div>

              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-first-name"
                >
                  First Name
                </label>

                <input
                  id="co-first-name"
                  type="text"
                  className="gb-form-input"
                  placeholder="Adaeze"
                  autoComplete="given-name"
                  value={form.firstName}
                  onChange={(e) => update("firstName", e.target.value)}
                />
              </div>

              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-last-name"
                >
                  Last Name
                </label>

                <input
                  id="co-last-name"
                  type="text"
                  className="gb-form-input"
                  placeholder="Okonkwo"
                  autoComplete="family-name"
                  value={form.lastName}
                  onChange={(e) => update("lastName", e.target.value)}
                />
              </div>

              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-phone"
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <svg viewBox="0 0 32 32" width="18" height="18" aria-hidden="true" style={{ color: "#25D366", flex: "0 0 auto" }}>
                      <path fill="currentColor" d="M16 2.7A13.1 13.1 0 0 0 4.7 22.4L3 29l6.8-1.8A13.1 13.1 0 1 0 16 2.7Zm0 23.8c-2 0-4-.5-5.7-1.6l-.4-.2-4 .1 1.1-3.8-.3-.4A10.4 10.4 0 1 1 16 26.5Z"/>
                      <path fill="currentColor" d="M22 18.8c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.6 8.6 0 0 1-2.6-1.6 9.7 9.7 0 0 1-1.8-2.2c-.2-.3 0-.5.1-.7l.5-.6.3-.5c.1-.2 0-.4 0-.6s-.7-1.8-1-2.5c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.2-1.2 2.8 1.2 3.2 1.4 3.4a11.5 11.5 0 0 0 4.4 4c.6.3 1.1.5 1.5.6.6.2 1.2.2 1.7.1.5-.1 1.9-.8 2.2-1.5.3-.7.3-1.3.2-1.5s-.3-.3-.6-.5Z"/>
                    </svg>
                    WhatsApp Number
                  </span>
                </label>

                <input
                  id="co-phone"
                  type="tel"
                  className="gb-form-input"
                  placeholder="09023021320"
                  autoComplete="tel"
                  value={form.phone}
                  onChange={(e) =>
                    update(
                      "phone",
                      e.target.value,
                    )
                  }
                />
                <p style={{ margin: "6px 0 0", fontSize: 12, lineHeight: 1.5, color: "#77736B" }}>
                  Please enter the number linked to your WhatsApp account so our team can contact you about your order.
                </p>
              </div>

              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-city"
                >
                  City
                </label>

                <input
                  id="co-city"
                  type="text"
                  className="gb-form-input"
                  placeholder="Lagos"
                  value={form.city}
                  onChange={(e) =>
                    update(
                      "city",
                      e.target.value,
                    )
                  }
                />
              </div>

              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-state"
                >
                  State
                </label>

                <input
                  id="co-state"
                  type="text"
                  className="gb-form-input"
                  placeholder="Lagos State"
                  value={form.state}
                  onChange={(e) =>
                    update(
                      "state",
                      e.target.value,
                    )
                  }
                />
              </div>

              <div className="gb-form-group">
                <label
                  className="gb-form-label"
                  htmlFor="co-country"
                >
                  Country
                </label>

                <input
                  id="co-country"
                  type="text"
                  className="gb-form-input"
                  value={form.country}
                  onChange={(e) =>
                    update(
                      "country",
                      e.target.value,
                    )
                  }
                />
              </div>

              <div className="gb-form-group full">
                <label
                  className="gb-form-label"
                  htmlFor="co-address"
                >
                  Delivery Address
                </label>

                <textarea
                  id="co-address"
                  className="gb-form-textarea"
                  placeholder="Street address, apartment, landmark..."
                  value={form.address}
                  onChange={(e) =>
                    update(
                      "address",
                      e.target.value,
                    )
                  }
                />
              </div>
            </div>

            {error && !isOutOfStock && (
              <div
                className="gb-checkout-alert"
                role="alert"
                aria-live="polite"
              >
                <div className="gb-checkout-alert-icon">
                  i
                </div>

                <div className="gb-checkout-alert-content">
                  <p className="gb-checkout-alert-title">
                    We couldn&apos;t continue your checkout
                  </p>

                  <p className="gb-checkout-alert-message">
                    {error}
                  </p>
                </div>
              </div>
            )}

            <section
              className="gb-checkout-payment-note"
              aria-labelledby="gb-payment-summary-title"
              style={{
                marginTop: 28,
                padding: "22px 20px",
                border: "1px solid rgba(32, 32, 32, 0.12)",
                borderRadius: 14,
                background: "#faf8f5",
                color: "#242424",
              }}
            >
              <p id="gb-payment-summary-title" style={{ margin: "0 0 18px", fontWeight: 700, fontSize: 17 }}>
                Payment Summary
              </p>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, marginBottom: 12, fontSize: 15 }}>
                <span>Product subtotal</span>
                <strong>{formatPrice(totalPrice)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, marginBottom: 14, fontSize: 15 }}>
                <span>Estimated Paystack fee <span style={{ fontSize: 12, color: "#777" }}>(Nigerian local payments)</span></span>
                <strong style={{ textAlign: "right" }}>{formatPrice(estimatePaystackLocalFeeKobo(Math.round(totalPrice * 100)) / 100)}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 16, paddingTop: 14, borderTop: "1px solid rgba(32, 32, 32, 0.14)", fontWeight: 700, fontSize: 16 }}>
                <span>Estimated total</span>
                <strong style={{ textAlign: "right" }}>{formatPrice(totalPrice + estimatePaystackLocalFeeKobo(Math.round(totalPrice * 100)) / 100)}</strong>
              </div>
              <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid rgba(32, 32, 32, 0.08)", fontSize: 14, lineHeight: 1.8, color: "#4b4741" }}>
                <p style={{ margin: "0 0 12px" }}>
                  This is an estimate for Nigerian local payments. Paystack confirms the actual processing fee during payment.
                </p>
                <p style={{ margin: "0 0 12px" }}>
                  International cards and some payment methods may attract different fees, so the final amount shown by Paystack can differ from this estimate.
                </p>
                <p style={{ margin: 0 }}>
                  Once you place your order and continue to payment, we&apos;ll reserve your bag for <strong>10 minutes</strong> while you complete checkout.
                </p>
              </div>
            </section>

            <button
              type="button"
              className="gb-btn gb-checkout-pay-btn"
              style={{
                width: "100%",
                minHeight: 54,
                marginTop: 24,
                fontSize: 15,
                fontWeight: 700,
              }}
              disabled={submitting}
              aria-disabled={submitting}
              onClick={handlePay}
            >
              {submitting
                ? "Placing order..."
                : "Place order"}
            </button>

            <div className="gb-checkout-back-wrap">
              <Link
                href="/cart"
                className="gb-checkout-back-link"
              >
                Back to Cart
              </Link>
            </div>
          </div>
        )}
      </main>

      {isOutOfStock && error && (
        <div
          className="gb-stock-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gb-stock-modal-title"
        >
          <button
            type="button"
            className="gb-stock-modal-backdrop"
            aria-label="Close stock update"
            onClick={closeStockDrawer}
          />

          <section className="gb-stock-sheet">
            <div className="gb-stock-sheet-accent" />

            <button
              type="button"
              className="gb-stock-sheet-close"
              onClick={closeStockDrawer}
              aria-label="Close stock update"
            >
              ×
            </button>

            <div className="gb-stock-sheet-heading">
              <span className="gb-stock-sheet-eyebrow">
                Your Selection
              </span>

              <h2 id="gb-stock-modal-title">
                Stock Update
              </h2>

              <div className="gb-stock-sheet-status">
                <span>!</span>

                <strong>
                  Availability Changed
                </strong>
              </div>
            </div>

            <div className="gb-stock-sheet-message">
              {unavailableItems.length > 0 ? (
                unavailableItems.map((item) => (
                  <div
                    key={`${item.productId}-${item.variantId ?? "base"}`}
                    style={{
                      marginBottom: 12,
                    }}
                  >
                    <strong>
                      {item.name}
                    </strong>

                    {item.available <= 0 ? (
                      <p style={{ marginTop: 5 }}>
                        Out of stock.
                      </p>
                    ) : (
                      <p style={{ marginTop: 5 }}>
                        Only {item.available}{" "}
                        {item.available === 1
                          ? "unit is"
                          : "units are"}{" "}
                        currently available.
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <p>{error}</p>
              )}

              <p
                style={{
                  marginTop: 12,
                  fontWeight: 600,
                }}
              >
                {customerCareWhatsApp
                  ? `Contact customer care: ${customerCareWhatsApp}`
                  : "Contact customer care for assistance."}
              </p>
            </div>

            <div className="gb-stock-sheet-note">
              <span className="gb-stock-sheet-note-icon">
                ◇
              </span>

              <div>
                <strong>
                  Need help with your order?
                </strong>

                <p>
                  Our customer care team can assist you with availability,
                  alternatives and your order.
                </p>
              </div>
            </div>

            <div className="gb-stock-sheet-actions">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="gb-stock-sheet-primary"
                >
                  <span>
                    Contact Customer Care
                  </span>

                  <span aria-hidden="true">
                    →
                  </span>
                </a>
              )}

              <Link
                href="/cart"
                className="gb-stock-sheet-secondary"
              >
                View Cart
              </Link>

              <Link
                href="/shop"
                className="gb-stock-sheet-secondary"
              >
                Continue Shopping
              </Link>
            </div>
          </section>
        </div>
      )}
    </>
  )
}