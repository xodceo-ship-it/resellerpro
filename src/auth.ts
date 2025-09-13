import basicAuth from "express-basic-auth";

export function adminAuth(user: string, pass: string) {
  return basicAuth({
    users: { [user]: pass },
    challenge: true,
    realm: "ebay-alerts-admin"
  });
}