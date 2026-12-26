const DEFAULT_BOOKING_EMAIL_API_URL = "https://royaladventures.codemathphp.co.za/api.php";

export async function sendBookingEmail(payload: Record<string, unknown>): Promise<boolean> {
  const endpoint =
    import.meta.env["VITE_BOOKING_EMAIL_API_URL"]?.trim() || DEFAULT_BOOKING_EMAIL_API_URL;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const result: unknown = await response.json();

    return (
      response.ok &&
      typeof result === "object" &&
      result !== null &&
      "ok" in result &&
      result.ok === true
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}
