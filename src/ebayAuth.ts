import axios from "axios";

const { EBAY_APP_ID, EBAY_CERT_ID, EBAY_ENV = "SANDBOX" } = process.env;

const TOKEN_URL =
  EBAY_ENV === "PROD"
    ? "https://api.ebay.com/identity/v1/oauth2/token"
    : "https://api.sandbox.ebay.com/identity/v1/oauth2/token";

export async function getAppToken(): Promise<string> {
  if (!EBAY_APP_ID || !EBAY_CERT_ID) {
    throw new Error("Missing EBAY_APP_ID or EBAY_CERT_ID");
  }
  const basic = Buffer.from(`${EBAY_APP_ID}:${EBAY_CERT_ID}`).toString("base64");
  const params = new URLSearchParams();
  params.set("grant_type", "client_credentials");
  params.set("scope", "https://api.ebay.com/oauth/api_scope");

  const { data } = await axios.post(
    TOKEN_URL,
    params.toString(),
    {
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      timeout: 15000,
    }
  );

  return data.access_token as string; // valid for ~2,700–3,600s
}
