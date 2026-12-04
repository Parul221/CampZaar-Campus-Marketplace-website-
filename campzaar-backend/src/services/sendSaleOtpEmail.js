async function sendSaleOtpEmail({ recipient, userName, listingTitle, code, expiresMinutes }) {
  const { RESEND_API_KEY: apiKey, EMAIL_FROM: from } = process.env;
  if (!apiKey || !from) throw new Error("Email delivery is not configured");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: "Confirm your CampZaar sale",
      text: [
        `Hi ${userName || "there"},`,
        "",
        `Use this one-time code to confirm the sale of "${listingTitle}":`,
        "",
        code,
        "",
        `This code expires in ${expiresMinutes} minutes. Do not share it with anyone.`,
        "The listing will only be marked sold after both the buyer and seller confirm.",
      ].join("\n"),
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Email provider returned ${response.status}: ${details.slice(0, 300)}`);
  }
}

module.exports = sendSaleOtpEmail;
